-- =============================================================================
-- Student details: the list the exam marking uses, uploaded from the LMS.
-- Safe to run more than once.
--
--   * New pages "student_details" (Operators) and "marks" (markers, used by the
--     next migration). Both can be given to members and need the login code.
--   * mark_students          One row per student. Markers can read it.
--   * mark_student_contacts  Emails, readable by Operators only.
--   * Nobody writes the tables directly. The functions below check who is asking.
--
-- This is separate from Concession students and A/L Results.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Page access (same as migration 089, plus the two new pages)
-- -----------------------------------------------------------------------------
create or replace function public.has_page(p_page text, p_edit boolean default false)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when coalesce((select auth.jwt() ->> 'aal'), '') <> 'aal2'
           and not (
             p_page = 'al_results'
             and not p.is_admin
             and not exists (
               select 1
               from auth.mfa_factors f
               where f.user_id = p.id
                 and f.factor_type::text = 'totp'
                 and f.status::text = 'verified'
             )
           ) then false
      when p.is_admin and p.is_main_admin then true
      when p.is_admin then
        case coalesce(p.page_access ->> p_page, 'edit')
          when 'edit' then true
          when 'view' then not p_edit
          else false
        end
      when p_page = any (array['papers', 'tasks', 'classes', 'notices', 'student_results', 'students', 'fee_reminders', 'tutes', 'post', 'class_ops', 'al_results', 'student_details', 'marks']) then
        case p.page_access ->> p_page
          when 'edit' then true
          when 'view' then not p_edit
          else false
        end
      else false
    end
    from public.profiles p
    where p.id = (select auth.uid()) and p.is_active
  ), false);
$$;

-- Operators upload and correct student details.
create or replace function public.mark_is_operator()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select public.has_page('student_details', true); $$;

-- Anyone who works with marks or with the student list.
create or replace function public.mark_can_open()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select public.has_page('marks') or public.has_page('student_details'); $$;

revoke all on function public.mark_is_operator(), public.mark_can_open() from public, anon, authenticated;
grant execute on function public.mark_is_operator(), public.mark_can_open() to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Tables
-- -----------------------------------------------------------------------------
-- A name as it is compared: plain small letters and Sinhala, single spaces.
-- NFKC first, because some students type their name in fancy Unicode letters.
-- nameKey() in lib/marks/names.ts must give the same answer.
create or replace function public.mark_name_key(p_name text)
returns text
language sql
immutable
strict
parallel safe
set search_path = ''
as $$ select btrim(regexp_replace(lower(normalize(p_name, NFKC)), E'[^a-z\\u0D80-\\u0DFF]+', ' ', 'g')); $$;

revoke all on function public.mark_name_key(text) from public, anon, authenticated;

create table if not exists public.mark_students (
  id             uuid primary key default gen_random_uuid(),
  student_no     text check (student_no ~ '^[0-9A-Z][0-9A-Z/-]{0,29}$'),
  full_name      text not null check (char_length(btrim(full_name)) between 1 and 180),
  name_key       text generated always as (public.mark_name_key(full_name)) stored,
  exam_year      integer not null check (exam_year between 2020 and 2040),
  district       text not null default '' check (char_length(district) <= 80),
  centre_id      uuid references public.centres (id) on delete set null,
  papers_written integer not null default 0 check (papers_written between 0 and 10000),
  to_check       boolean not null default false,
  created_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create unique index if not exists mark_students_no_unique on public.mark_students (student_no) where student_no is not null;
create index if not exists mark_students_year_name_idx on public.mark_students (exam_year, name_key, id);

create table if not exists public.mark_student_contacts (
  student_id uuid primary key references public.mark_students (id) on delete cascade,
  email      text not null unique check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 200)
);

alter table public.mark_students enable row level security;
alter table public.mark_student_contacts enable row level security;
revoke all on table public.mark_students, public.mark_student_contacts from public, anon, authenticated;
grant select on table public.mark_students, public.mark_student_contacts to authenticated;

drop policy if exists "mark_students: marking staff read" on public.mark_students;
create policy "mark_students: marking staff read" on public.mark_students
  for select to authenticated using ((select public.mark_can_open()));

drop policy if exists "mark_student_contacts: operators read" on public.mark_student_contacts;
create policy "mark_student_contacts: operators read" on public.mark_student_contacts
  for select to authenticated using ((select public.mark_is_operator()));

-- -----------------------------------------------------------------------------
-- 3. Upload the list. p_save = false only says what would happen.
--    Rows are matched by email, then by ID when the saved student has no email.
--    outcome: new, updated, same, or look (a person must decide, never saved).
--    A row may carry "seen", the changes a check gave for it. If saving would now do
--    something else, the student was changed in between and the row is left alone.
-- -----------------------------------------------------------------------------
create or replace function public.mark_students_import(p_rows jsonb, p_save boolean)
returns table (row_no integer, outcome text, student_id uuid, changes jsonb)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  result jsonb;
  n_new integer;
  n_updated integer;
  n_look integer;
begin
  if not public.mark_is_operator() then
    raise exception 'You are not allowed to upload student details.' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 1000 then
    raise exception 'Send between 0 and 1,000 students at a time.' using errcode = 'P0001';
  end if;
  -- One change to the list at a time. Two uploads at once would both see the same student as new.
  if p_save then
    perform pg_advisory_xact_lock(hashtext('mark_students'));
  end if;

  with incoming as (
    select
      r.row_no,
      left(btrim(regexp_replace(coalesce(r.name, ''), '\s+', ' ', 'g')), 180) as full_name,
      lower(btrim(coalesce(r.email, ''))) as email,
      nullif(upper(btrim(coalesce(r.student_no, ''))), '') as student_no,
      r.exam_year,
      left(btrim(coalesce(r.district, '')), 80) as district,
      -- greatest() skips nulls, so an empty cell must stay empty here.
      case when r.papers_written is not null then least(greatest(r.papers_written, 0), 10000) end as papers_written,
      r.seen
    from jsonb_to_recordset(p_rows) as r(
      row_no integer, name text, email text, student_no text,
      exam_year integer, district text, papers_written integer, seen jsonb
    )
  ),
  counted as (
    select i.*,
      count(*) over (partition by i.email) as same_email,
      count(*) over (partition by i.student_no) as same_no
    from incoming i
  ),
  -- The saved student each row belongs to, if any.
  found as (
    select i.*,
      by_email.id as email_id,
      by_no.id as no_id,
      no_contact.email as no_email,
      coalesce(by_email.id, by_no.id) as match_id
    from counted i
    left join public.mark_student_contacts c on c.email = i.email
    left join public.mark_students by_email on by_email.id = c.student_id
    left join public.mark_students by_no on by_no.student_no = i.student_no
    left join public.mark_student_contacts no_contact on no_contact.student_id = by_no.id
  ),
  judged as (
    select f.*,
      s.full_name as old_name, s.student_no as old_no, s.exam_year as old_year, s.district as old_district,
      s.papers_written as old_papers, s.to_check as old_to_check,
      case
        when f.full_name = '' then 'No name'
        when f.email = '' then 'No email'
        when f.email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(f.email) > 200 then 'This is not an email address'
        when f.exam_year is null or f.exam_year not between 2020 and 2040 then 'The exam year is not between 2020 and 2040'
        when f.student_no !~ '^[0-9A-Z][0-9A-Z/-]{0,29}$' then 'The ID can only have letters, numbers, / and -'
        when f.same_email > 1 then 'This email is in the file twice'
        when f.student_no is not null and f.same_no > 1 then 'This ID is in the file twice'
        when f.email_id is not null and f.no_id is not null and f.no_id <> f.email_id
          then 'ID ' || f.student_no || ' belongs to another student'
        when f.email_id is null and f.no_id is not null and f.no_email is not null
          then 'ID ' || f.student_no || ' belongs to another student'
        when s.student_no <> f.student_no
          then 'The saved ID is ' || s.student_no || ', the file says ' || f.student_no
      end as reason
    from found f
    left join public.mark_students s on s.id = f.match_id
  ),
  compared as materialized (
    select j.*,
      case when j.match_id is null then gen_random_uuid() else j.match_id end as target_id,
      case when j.reason is not null then jsonb_build_object('reason', j.reason)
        when j.match_id is null then '{}'::jsonb
        else jsonb_strip_nulls(jsonb_build_object(
          'full_name', case when j.full_name <> j.old_name then jsonb_build_array(j.old_name, j.full_name) end,
          'student_no', case when j.old_no is null and j.student_no is not null then jsonb_build_array(null, j.student_no) end,
          'email', case when j.email_id is null then jsonb_build_array(null, j.email) end,
          'exam_year', case when j.exam_year <> j.old_year then jsonb_build_array(j.old_year, j.exam_year) end,
          'district', case when j.district <> '' and j.district <> j.old_district then jsonb_build_array(j.old_district, j.district) end,
          'papers_written', case when j.papers_written <> j.old_papers then jsonb_build_array(j.old_papers, j.papers_written) end,
          'to_check', case when j.old_to_check then jsonb_build_array(true, false) end
        ))
      end as diff
    from judged j
  ),
  sorted as materialized (
    select c.*,
      case
        when c.reason is not null then 'look'
        when c.match_id is not null and c.diff = '{}'::jsonb then 'same'
        when p_save and c.seen <> c.diff then 'look'
        when c.match_id is null then 'new'
        else 'updated'
      end as verdict
    from compared c
  ),
  added as (
    insert into public.mark_students (id, student_no, full_name, exam_year, district, papers_written, created_by)
    select c.target_id, c.student_no, c.full_name, c.exam_year, c.district, coalesce(c.papers_written, 0), (select auth.uid())
    from sorted c
    where p_save and c.verdict = 'new'
  ),
  changed as (
    update public.mark_students s
    set student_no = coalesce(s.student_no, c.student_no),
        full_name = c.full_name,
        exam_year = c.exam_year,
        district = coalesce(nullif(c.district, ''), s.district),
        papers_written = coalesce(c.papers_written, s.papers_written),
        to_check = false,
        updated_at = now()
    from sorted c
    where p_save and c.verdict = 'updated' and s.id = c.target_id
  ),
  contacts as (
    insert into public.mark_student_contacts (student_id, email)
    select c.target_id, c.email
    from sorted c
    where p_save and c.email_id is null and c.verdict in ('new', 'updated')
  )
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'row_no', c.row_no, 'outcome', c.verdict,
      'changes', case when c.verdict = 'look' and c.reason is null
        then jsonb_build_object('reason', 'Changed after the check') else c.diff end,
      'student_id', case when c.match_id is not null or (p_save and c.verdict = 'new') then c.target_id end
    ) order by c.row_no), '[]'::jsonb),
    count(*) filter (where c.verdict = 'new'),
    count(*) filter (where c.verdict = 'updated'),
    count(*) filter (where c.verdict = 'look')
  into result, n_new, n_updated, n_look
  from sorted c;

  if p_save and n_new + n_updated > 0 then
    perform public.write_activity('student_details.imported', 'mark_student', null, null,
      'Uploaded student details: ' || n_new || ' new, ' || n_updated || ' updated',
      jsonb_build_object('new', n_new, 'updated', n_updated, 'look', n_look));
  end if;

  return query
    select x.row_no, x.outcome, x.student_id, x.changes
    from jsonb_to_recordset(result) as x(row_no integer, outcome text, student_id uuid, changes jsonb);
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Add or correct one student. An Operator saving a student has checked them.
--    p_seen is updated_at as it was when the student was opened, so an old page
--    never wipes an ID or email that arrived since.
-- -----------------------------------------------------------------------------
create or replace function public.mark_student_save(
  p_id uuid, p_no text, p_name text, p_email text, p_year integer, p_district text, p_centre uuid default null,
  p_seen timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_no text := nullif(upper(btrim(coalesce(p_no, ''))), '');
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_district text := btrim(coalesce(p_district, ''));
  v_id uuid;
  v_updated timestamptz;
begin
  if not public.mark_is_operator() then
    raise exception 'You are not allowed to change student details.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('mark_students'));
  if p_id is not null then
    select s.updated_at into v_updated from public.mark_students s where s.id = p_id;
    if v_updated is null then
      raise exception 'This student is no longer in the list.' using errcode = 'P0001';
    end if;
    if v_updated is distinct from p_seen then
      raise exception 'This student changed since you opened it. Close this and open the student again.' using errcode = 'P0001';
    end if;
  end if;
  if v_name = '' then
    raise exception 'Enter the name.' using errcode = 'P0001';
  end if;
  if char_length(v_name) > 180 or char_length(v_district) > 80 then
    raise exception 'The name or the district is too long.' using errcode = 'P0001';
  end if;
  if v_no !~ '^[0-9A-Z][0-9A-Z/-]{0,29}$' then
    raise exception 'The ID can only have letters, numbers, / and -.' using errcode = 'P0001';
  end if;
  if v_email <> '' and (v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 200) then
    raise exception 'Enter a full email address.' using errcode = 'P0001';
  end if;
  if p_year is null or p_year not between 2020 and 2040 then
    raise exception 'The exam year must be between 2020 and 2040.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.mark_students s where s.student_no = v_no and s.id is distinct from p_id) then
    raise exception 'Another student already has this ID.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.mark_student_contacts c where c.email = v_email and c.student_id is distinct from p_id) then
    raise exception 'Another student already has this email.' using errcode = 'P0001';
  end if;

  if p_id is null then
    insert into public.mark_students (student_no, full_name, exam_year, district, centre_id, created_by)
    values (v_no, v_name, p_year, v_district, p_centre, (select auth.uid()))
    returning id into v_id;
  else
    update public.mark_students
    set student_no = v_no, full_name = v_name, exam_year = p_year, district = v_district,
        centre_id = p_centre, to_check = false, updated_at = now()
    where id = p_id
    returning id into v_id;
  end if;

  if v_email = '' then
    delete from public.mark_student_contacts where student_id = v_id;
  else
    insert into public.mark_student_contacts as c (student_id, email) values (v_id, v_email)
    on conflict (student_id) do update set email = excluded.email where c.email <> excluded.email;
  end if;

  perform public.write_activity(
    case when p_id is null then 'student_details.added' else 'student_details.changed' end,
    'mark_student', v_id::text, null,
    case when p_id is null then 'Added a student to Student details' else 'Changed a student in Student details' end);
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Join two entries of the same student. p_into stays, p_from goes.
--    (The marks migration makes this move the marks too.)
-- -----------------------------------------------------------------------------
create or replace function public.mark_student_merge(p_from uuid, p_into uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.mark_students;
  b public.mark_students;
  a_email text;
  b_email text;
begin
  if not public.mark_is_operator() then
    raise exception 'You are not allowed to merge students.' using errcode = '42501';
  end if;
  if p_from = p_into then
    raise exception 'Choose two different students.' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext('mark_students'));
  select * into a from public.mark_students where id = p_from;
  select * into b from public.mark_students where id = p_into;
  if a.id is null or b.id is null then
    raise exception 'This student is no longer in the list.' using errcode = 'P0001';
  end if;
  select email into a_email from public.mark_student_contacts where student_id = p_from;
  select email into b_email from public.mark_student_contacts where student_id = p_into;
  if a.student_no <> b.student_no then
    raise exception 'These students have two different IDs, % and %. Correct one first.', a.student_no, b.student_no
      using errcode = 'P0001';
  end if;
  if a_email <> b_email then
    raise exception 'These students have two different emails. Correct one first.' using errcode = 'P0001';
  end if;

  delete from public.mark_students where id = p_from;
  update public.mark_students
  set student_no = coalesce(b.student_no, a.student_no),
      centre_id = coalesce(b.centre_id, a.centre_id),
      district = coalesce(nullif(b.district, ''), a.district),
      papers_written = greatest(a.papers_written, b.papers_written),
      to_check = a.to_check and b.to_check,
      updated_at = now()
  where id = p_into;
  if b_email is null and a_email is not null then
    insert into public.mark_student_contacts (student_id, email) values (p_into, a_email);
  end if;

  perform public.write_activity('student_details.merged', 'mark_student', p_into::text, null,
    'Merged two entries of one student', jsonb_build_object('from', p_from));
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Find students by ID or by words of the name, in any order
-- -----------------------------------------------------------------------------
create or replace function public.mark_students_search(p_q text, p_year integer, p_limit integer default 20)
returns table (
  id uuid, student_no text, full_name text, district text, exam_year integer, centre_id uuid, to_check boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with typed as (
    select upper(btrim(coalesce(p_q, ''))) as no, public.mark_name_key(coalesce(p_q, '')) as key
  )
  select s.id, s.student_no, s.full_name, s.district, s.exam_year, s.centre_id, s.to_check
  from public.mark_students s, typed t
  where (select public.mark_can_open())
    and t.no <> ''
    and (p_year is null or s.exam_year = p_year)
    and (
      starts_with(s.student_no, t.no)
      or (t.key <> '' and not exists (
        select 1 from unnest(string_to_array(t.key, ' ')) as w where strpos(s.name_key, w) = 0
      ))
    )
  order by (s.student_no = t.no) is true desc, starts_with(s.name_key, t.key) desc, s.name_key, s.id
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

-- Counts for the top of the page.
create or replace function public.mark_students_summary()
returns table (exam_year integer, students integer, no_id integer, to_check integer)
language sql
stable
security definer
set search_path = ''
as $$
  select s.exam_year, count(*)::integer, (count(*) filter (where s.student_no is null))::integer,
    (count(*) filter (where s.to_check))::integer
  from public.mark_students s
  where (select public.mark_can_open())
  group by s.exam_year
  order by s.exam_year desc;
$$;

revoke all on function
  public.mark_students_import(jsonb, boolean),
  public.mark_student_save(uuid, text, text, text, integer, text, uuid, timestamptz),
  public.mark_student_merge(uuid, uuid),
  public.mark_students_search(text, integer, integer),
  public.mark_students_summary()
from public, anon, authenticated;
grant execute on function
  public.mark_students_import(jsonb, boolean),
  public.mark_student_save(uuid, text, text, text, integer, text, uuid, timestamptz),
  public.mark_student_merge(uuid, uuid),
  public.mark_students_search(text, integer, integer),
  public.mark_students_summary()
to authenticated;
