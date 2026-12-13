-- Online answers, matched by the student's ID and name only.
--
-- The email typed in a Google Form is often not the student's real (LMS) email,
-- so it no longer finds a student. A row is sure when its ID is saved and its name
-- does not belong to someone else, or when its ID is one digit off a saved ID and
-- the names agree (a student who typed 27008 for 270018). The rest wait for an
-- Operator, with a suggestion. The Form's email is kept with the answer, apart from
-- the LMS email, for the Excel export. Safe to run twice.

alter table public.mark_answers add column if not exists form_email text;
alter table public.mark_answers drop constraint if exists mark_answers_form_email_check;
alter table public.mark_answers add constraint mark_answers_form_email_check
  check (form_email is null or length(form_email) <= 320);

-- Markers read the answer files, not the emails students typed.
revoke select on public.mark_answers from authenticated;
grant select (sheet_id, part_id, file_id, sent_at, sent_count, added_at) on public.mark_answers to authenticated;

-- The words of a name, without case, dots or initials of one letter.
create or replace function public.mark_name_words(p_name text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(distinct w), '{}')
  from regexp_split_to_table(lower(regexp_replace(coalesce(p_name, ''), '[^[:alpha:]]+', ' ', 'g')), ' ') w
  where length(w) >= 2;
$$;

-- Every word of the shorter name is in the other ("Samadhi Sathsari" and "K. Samadhi Sathsari").
create or replace function public.mark_names_agree(a text, b text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select cardinality(x) > 0 and cardinality(y) > 0 and (x <@ y or y <@ x)
  from (select public.mark_name_words(a) as x, public.mark_name_words(b) as y) n;
$$;

-- The names have at least one word in common.
create or replace function public.mark_names_share(a text, b text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select public.mark_name_words(a) && public.mark_name_words(b);
$$;

-- Two IDs one digit apart: one missing, one extra or one different.
create or replace function public.mark_one_off(a text, b text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  i integer := 1;
  la integer := length(a);
  lb integer := length(b);
begin
  if a is null or b is null or a = b or abs(la - lb) > 1 then
    return false;
  end if;
  while i <= least(la, lb) and substr(a, i, 1) = substr(b, i, 1) loop
    i := i + 1;
  end loop;
  if la = lb then
    return substr(a, i + 1) = substr(b, i + 1);
  elsif la > lb then
    return substr(a, i + 1) = substr(b, i);
  end if;
  return substr(a, i) = substr(b, i + 1);
end;
$$;

create or replace function public.mark_online_bring_in(p_paper uuid, p_rows jsonb, p_save boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  v_operator boolean := public.mark_is_operator();
  v_halls uuid[] := public.mark_halls_of((select auth.uid()));
  v_exam uuid;
  v_kind text;
  v_title text;
  v_name text;
  v_part uuid;
  v_part_name text;
  v_parts integer;
  v_online uuid;
  v_rows jsonb;
  v_added integer := 0;
begin
  perform public.mark_require_entry();
  select p.exam_id, p.part, p.title into v_exam, v_kind, v_title from public.papers p where p.id = p_paper;
  if v_exam is null or v_kind not in ('mcq', 'essay') then
    raise exception 'Only an MCQ or an SE & Essay paper of an exam has an online sheet.' using errcode = 'P0001';
  end if;
  v_name := public.mark_hold_exam(v_exam, false);

  select min(x.id::text)::uuid, min(x.name), count(*) into v_part, v_part_name, v_parts
  from public.exam_parts x
  where x.exam_id = v_exam
    and case when v_kind = 'mcq' then x.name ~* '\mmcq\M' and x.name !~* 'essay|\mse\M'
             else x.name ~* 'essay|\mse\M' and x.name !~* '\mmcq\M' end;
  if v_parts <> 1 then
    raise exception '% has no single % part on the Marks desk.', v_name,
      case when v_kind = 'mcq' then 'MCQ' else 'SE & Essay' end using errcode = 'P0001';
  end if;

  select c.id into v_online from public.centres c
  where lower(btrim(c.name)) = 'online' and c.is_active
  order by c.sort_order, c.created_at
  limit 1;
  if v_online is null then
    raise exception 'Add a hall named Online first.' using errcode = 'P0001';
  end if;
  if v_halls is not null and not (v_online = any (v_halls)) then
    raise exception 'Only markers of the Online hall can check the online sheet.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 3000 then
    raise exception 'Send up to 3,000 rows at a time.' using errcode = 'P0001';
  end if;

  with r as (
    select (x ->> 'row')::integer as row_no,
           nullif(upper(regexp_replace(coalesce(x ->> 'no', ''), '[#\s]', '', 'g')), '') as no,
           nullif(btrim(coalesce(x ->> 'name', '')), '') as name,
           -- The Form's email is kept as it was typed, but never used to find the student.
           case when lower(btrim(x ->> 'email')) ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(btrim(x ->> 'email')) <= 320
                then lower(btrim(x ->> 'email')) end as email,
           x ->> 'file' as file,
           (x ->> 'sent')::timestamptz as sent,
           least(greatest(coalesce((x ->> 'count')::integer, 1), 1), 100) as cnt,
           case when v_operator then (select s.id from public.mark_students s where s.id = (x ->> 'student')::uuid) end as pick
    from jsonb_array_elements(p_rows) x
  ),
  m as (
    select r.*, o.id as by_no, o.full_name as no_name,
           -- One digit missing, extra or wrong, and the same name: only one such student.
           (select case when count(*) = 1 then min(s.id::text)::uuid end from public.mark_students s
            where o.id is null and r.name is not null and public.mark_one_off(s.student_no, r.no)
              and public.mark_names_agree(s.full_name, r.name)) as near,
           -- For a suggestion only: the one student with that name, or the one ID a digit away.
           (select case when count(*) = 1 then min(s.id::text)::uuid end from public.mark_students s
            where r.name is not null and public.mark_names_agree(s.full_name, r.name)) as by_name,
           (select case when count(*) = 1 then min(s.id::text)::uuid end from public.mark_students s
            where o.id is null and public.mark_one_off(s.student_no, r.no)) as near_any
    from r
    left join public.mark_students o on o.student_no = r.no
  ),
  v as (
    select m.*,
           case
             when m.file is null or m.file !~ '^[A-Za-z0-9_-]{10,200}$' then 'no_file'
             when m.pick is not null then null
             when m.by_no is not null and m.name is not null and not public.mark_names_share(m.no_name, m.name) then 'name_differs'
             when m.by_no is not null or m.near is not null then null
             when m.no is not null then 'unknown_id'
             else 'no_id'
           end as reason,
           coalesce(m.pick, m.by_no, m.near) as student,
           coalesce(m.by_name, m.by_no, m.near_any) as hint
    from m
  ),
  -- A student who sent more than once: the newest file, and how many times.
  sure as (
    select distinct on (v.student) v.row_no, v.student, v.file, v.sent, v.email,
           sum(v.cnt) over (partition by v.student)::integer as cnt
    from v
    where v.reason is null
    order by v.student, v.sent desc nulls last, v.row_no desc
  ),
  judged as (
    select s.row_no, s.student, s.file, s.sent, s.cnt, s.email,
           case
             when sh.id is null then 'added'
             when sh.centre_id is not null and sh.centre_id <> v_online then 'other_hall'
             when a.file_id = s.file and a.sent_count = s.cnt and a.form_email is not distinct from s.email then 'same'
             else 'attached'
           end as verdict
    from sure s
    left join public.mark_sheets sh on sh.exam_id = v_exam and sh.student_id = s.student
    left join public.mark_answers a on a.sheet_id = sh.id and a.part_id = v_part
  )
  select jsonb_build_object(
    'judged', coalesce((select jsonb_agg(to_jsonb(j)) from judged j), '[]'::jsonb),
    'look', coalesce((
      select jsonb_agg(jsonb_build_object('row', v.row_no, 'reason', v.reason,
               'suggest', case when v.reason <> 'no_file' then v.hint end)
             order by v.row_no)
      from v where v.reason is not null), '[]'::jsonb))
  into v_rows;

  if p_save then
    insert into public.mark_sheets (exam_id, student_id, centre_id, added_by)
    select v_exam, j.student, v_online, me
    from jsonb_to_recordset(v_rows -> 'judged') as j (student uuid, verdict text)
    where j.verdict = 'added'
    order by j.student
    on conflict (exam_id, student_id) do nothing;
    get diagnostics v_added = row_count;

    insert into public.mark_answers as a (sheet_id, part_id, file_id, sent_at, sent_count, form_email)
    select sh.id, v_part, j.file, j.sent, j.cnt, j.email
    from jsonb_to_recordset(v_rows -> 'judged') as j (student uuid, file text, sent timestamptz, cnt integer, email text, verdict text)
    join public.mark_sheets sh on sh.exam_id = v_exam and sh.student_id = j.student
    where j.verdict <> 'same'
    on conflict (sheet_id, part_id) do update
      set file_id = excluded.file_id, sent_at = excluded.sent_at, sent_count = excluded.sent_count,
          form_email = excluded.form_email, added_at = now()
      where (a.file_id, a.sent_count, a.form_email) is distinct from (excluded.file_id, excluded.sent_count, excluded.form_email);

    update public.mark_answer_sheets a set checked_at = now() where a.paper_id = p_paper;
    if v_added > 0 then
      perform public.write_activity('marks.online_added', 'exam', v_exam::text, null,
        'Added ' || v_added || case when v_added = 1 then ' student' else ' students' end
        || ' to ' || v_name || ' from the online sheet of ' || v_title);
    end if;
  end if;

  return jsonb_build_object(
    'part', v_part_name,
    'added', v_added,
    'rows', (
      select coalesce(jsonb_agg(jsonb_build_object('row', j.row_no, 'verdict', j.verdict, 'count', j.cnt,
               'student', jsonb_build_object('id', s.id, 'name', s.full_name, 'no', s.student_no)) order by j.row_no), '[]'::jsonb)
      from jsonb_to_recordset(v_rows -> 'judged') as j (row_no integer, student uuid, cnt integer, verdict text)
      join public.mark_students s on s.id = j.student),
    'look', (
      select coalesce(jsonb_agg(jsonb_build_object('row', l.row, 'reason', l.reason,
               'suggest', case when s.id is not null then jsonb_build_object('id', s.id, 'name', s.full_name, 'no', s.student_no) end)
               order by l.row), '[]'::jsonb)
      from jsonb_to_recordset(v_rows -> 'look') as l (row integer, reason text, suggest uuid)
      left join public.mark_students s on s.id = l.suggest));
end;
$$;

revoke all on function public.mark_online_bring_in(uuid, jsonb, boolean) from public, anon;
grant execute on function public.mark_online_bring_in(uuid, jsonb, boolean) to authenticated;

-- For the Excel export: the emails students typed in the Forms of this exam. Operators only.
create or replace function public.mark_form_emails(p_exam uuid, p_students uuid[])
returns table (student_id uuid, email text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.mark_require_operator();
  return query
  select distinct s.student_id, a.form_email
  from public.mark_answers a
  join public.mark_sheets s on s.id = a.sheet_id
  where s.exam_id = p_exam and s.student_id = any (p_students) and a.form_email is not null
  order by s.student_id, a.form_email;
end;
$$;
revoke all on function public.mark_form_emails(uuid, uuid[]) from public, anon;
grant execute on function public.mark_form_emails(uuid, uuid[]) to authenticated;
