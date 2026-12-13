-- =============================================================================
-- 100: Online answers
-- Students who write a paper online send it through a Google Form. A main admin
-- or Operator keeps the Form's sheet link on the paper. Checking the sheet adds
-- the students it surely knows to the exam in the Online hall and keeps the
-- answer file beside their mark. Rows it is not sure of wait for an Operator.
-- Needs 099. Safe to run twice, and safe to run before the new page is live.
-- =============================================================================

-- The sheet link of an MCQ or SE & Essay paper. Kept apart from papers, so only
-- the marking team sees it: the Form sheet holds students' phone numbers.
create table if not exists public.mark_answer_sheets (
  paper_id   uuid primary key references public.papers (id) on delete cascade,
  url        text not null check (url ~ '^https://docs\.google\.com/spreadsheets/d/[A-Za-z0-9_-]{20,}' and char_length(url) <= 500),
  checked_at timestamptz,
  set_by     uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists mark_answer_sheets_set_by_idx on public.mark_answer_sheets (set_by);
alter table public.mark_answer_sheets enable row level security;
revoke all on public.mark_answer_sheets from public, anon, authenticated;

-- One answer file per student and part, from the newest time they sent it.
create table if not exists public.mark_answers (
  sheet_id   uuid not null references public.mark_sheets (id) on delete cascade,
  part_id    uuid not null references public.exam_parts (id) on delete cascade,
  file_id    text not null check (file_id ~ '^[A-Za-z0-9_-]{10,200}$'),
  sent_at    timestamptz,
  sent_count integer not null default 1 check (sent_count between 1 and 100),
  added_at   timestamptz not null default now(),
  primary key (sheet_id, part_id)
);
create index if not exists mark_answers_part_idx on public.mark_answers (part_id);
alter table public.mark_answers enable row level security;
revoke all on public.mark_answers from public, anon, authenticated;
grant select on public.mark_answers to authenticated;
drop policy if exists "mark_answers: marking staff read" on public.mark_answers;
create policy "mark_answers: marking staff read" on public.mark_answers
  for select to authenticated using ((select public.mark_can_open()));

-- The sheet links of an exam's papers, for the marking team.
create or replace function public.mark_answer_sheets(p_exam uuid)
returns table (paper_id uuid, title text, part text, url text, checked_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.mark_can_open() then
    raise exception 'You are not allowed to see marks.' using errcode = '42501';
  end if;
  return query
    select p.id, p.title, p.part, a.url, a.checked_at
    from public.papers p
    left join public.mark_answer_sheets a on a.paper_id = p.id
    where p.exam_id = p_exam and p.part in ('mcq', 'essay') and p.status <> 'cancelled'
    order by p.part desc, p.created_at;
end;
$$;

-- Keep or clear a paper's sheet link. Operators and main admins only.
create or replace function public.mark_answer_sheet_set(p_paper uuid, p_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
  v_url text := nullif(btrim(coalesce(p_url, '')), '');
begin
  perform public.mark_require_operator();
  select p.title into v_title from public.papers p
  where p.id = p_paper and p.exam_id is not null and p.part in ('mcq', 'essay');
  if v_title is null then
    raise exception 'Only an MCQ or an SE & Essay paper of an exam has an online sheet.' using errcode = 'P0001';
  end if;
  if v_url is null then
    delete from public.mark_answer_sheets a where a.paper_id = p_paper;
  else
    insert into public.mark_answer_sheets as a (paper_id, url, set_by)
    values (p_paper, v_url, (select auth.uid()))
    on conflict (paper_id) do update
      set url = excluded.url, set_by = excluded.set_by, updated_at = now(), checked_at = null
      where a.url is distinct from excluded.url;
  end if;
  perform public.write_activity('marks.answer_sheet', 'paper', p_paper::text, null,
    case when v_url is null then 'Removed the online sheet of ' else 'Set the online sheet of ' end || v_title);
end;
$$;

-- Check the rows of a paper's online sheet. p_rows: [{row, no, email, file, sent, count, student}].
-- "student" is an Operator's choice for a row that needed a look. Rows are matched
-- by ID, then by email. Nothing is saved unless p_save.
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
           nullif(lower(btrim(coalesce(x ->> 'email', ''))), '') as email,
           x ->> 'file' as file,
           (x ->> 'sent')::timestamptz as sent,
           least(greatest(coalesce((x ->> 'count')::integer, 1), 1), 100) as cnt,
           case when v_operator then (select s.id from public.mark_students s where s.id = (x ->> 'student')::uuid) end as pick
    from jsonb_array_elements(p_rows) x
  ),
  m as (
    select r.*,
           (select s.id from public.mark_students s where s.student_no = r.no) as by_no,
           (select c.student_id from public.mark_student_contacts c where c.email = r.email) as by_email
    from r
  ),
  v as (
    select m.*,
           case
             when m.file is null or m.file !~ '^[A-Za-z0-9_-]{10,200}$' then 'no_file'
             when m.pick is not null then null
             when m.by_no is not null and m.by_email is not null and m.by_email <> m.by_no then 'two_students'
             when m.by_no is not null then null
             when m.no is not null and m.by_email is not null then 'unknown_id'
             when m.no is null and m.by_email is not null then null
             else 'no_match'
           end as reason,
           coalesce(m.pick, m.by_no, m.by_email) as student
    from m
  ),
  -- A student who sent more than once: the newest file, and how many times.
  sure as (
    select distinct on (v.student) v.row_no, v.student, v.file, v.sent,
           sum(v.cnt) over (partition by v.student)::integer as cnt
    from v
    where v.reason is null
    order by v.student, v.sent desc nulls last, v.row_no desc
  ),
  judged as (
    select s.row_no, s.student, s.file, s.sent, s.cnt,
           case
             when sh.id is null then 'added'
             when sh.centre_id is not null and sh.centre_id <> v_online then 'other_hall'
             when a.file_id = s.file and a.sent_count = s.cnt then 'same'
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
               'suggest', case when v.reason in ('two_students', 'unknown_id') then v.student end)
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

    insert into public.mark_answers as a (sheet_id, part_id, file_id, sent_at, sent_count)
    select sh.id, v_part, j.file, j.sent, j.cnt
    from jsonb_to_recordset(v_rows -> 'judged') as j (student uuid, file text, sent timestamptz, cnt integer, verdict text)
    join public.mark_sheets sh on sh.exam_id = v_exam and sh.student_id = j.student
    where j.verdict <> 'same'
    on conflict (sheet_id, part_id) do update
      set file_id = excluded.file_id, sent_at = excluded.sent_at, sent_count = excluded.sent_count, added_at = now()
      where (a.file_id, a.sent_count) is distinct from (excluded.file_id, excluded.sent_count);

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

revoke all on function public.mark_answer_sheets(uuid), public.mark_answer_sheet_set(uuid, text),
  public.mark_online_bring_in(uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.mark_answer_sheets(uuid), public.mark_answer_sheet_set(uuid, text),
  public.mark_online_bring_in(uuid, jsonb, boolean) to authenticated;

-- How far marking has gone for each part of these exams. Counts only, for anyone
-- signed in, so the Papers pages can say "Marking 212 of 347" without showing marks.
create or replace function public.mark_paper_progress(p_exams uuid[])
returns table (exam_id uuid, part_kind text, total integer, done integer, state text)
language sql
stable
security definer
set search_path = ''
as $$
  select x.exam_id,
         case when p.name ~* '\mmcq\M' and p.name !~* 'essay|\mse\M' then 'mcq'
              when p.name ~* 'essay|\mse\M' and p.name !~* '\mmcq\M' then 'essay'
              else 'other' end,
         (select count(*) from public.mark_sheets s where s.exam_id = x.exam_id)::integer,
         (select count(*) from public.mark_entries e join public.mark_sheets s on s.id = e.sheet_id
          where s.exam_id = x.exam_id and e.part_id = p.id and e.status <> 'waiting')::integer,
         x.state
  from public.mark_exams x
  join public.exam_parts p on p.exam_id = x.exam_id
  where x.exam_id = any (p_exams) and (select auth.uid()) is not null
  limit 2000;
$$;
revoke all on function public.mark_paper_progress(uuid[]) from public, anon, authenticated;
grant execute on function public.mark_paper_progress(uuid[]) to authenticated;
