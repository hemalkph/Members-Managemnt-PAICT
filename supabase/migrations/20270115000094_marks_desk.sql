-- =============================================================================
-- Marks desk: marks of every student for every paper of an exam, entered by
-- several people at once. Safe to run more than once. Run migration 093 first.
--
--   * mark_exams         An exam opened for marking: pass mark, grades, locked or not.
--   * mark_sheets        A student on an exam, with the hall and a remark.
--   * mark_entries       One paper of one student: waiting, marked, or missing
--                        (did not write it), and who marks it.
--   * mark_entry_log     Every change of a mark. Never changed or removed.
--   * mark_paper_counts  How many papers arrived from each hall.
--   * Nobody writes the tables directly. The functions below check who is asking.
--
-- This is separate from Student results and A/L Results.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------
create table if not exists public.mark_exams (
  exam_id      uuid primary key references public.exams (id) on delete restrict,
  pass_percent numeric(5, 2) not null default 35 check (pass_percent between 0 and 100),
  grades       jsonb not null check (jsonb_typeof(grades) = 'array'),
  state        text not null default 'open' check (state in ('open', 'locked')),
  opened_by    uuid references public.profiles (id) on delete set null,
  opened_at    timestamptz not null default now(),
  locked_by    uuid references public.profiles (id) on delete set null,
  locked_at    timestamptz,
  updated_at   timestamptz not null default now()
);

create table if not exists public.mark_sheets (
  id         uuid primary key default gen_random_uuid(),
  exam_id    uuid not null references public.mark_exams (exam_id) on delete cascade,
  student_id uuid not null references public.mark_students (id) on delete restrict,
  centre_id  uuid references public.centres (id) on delete set null,
  remarks    text not null default '' check (char_length(remarks) <= 300),
  added_by   uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (exam_id, student_id)
);
create index if not exists mark_sheets_student_idx on public.mark_sheets (student_id);

create table if not exists public.mark_entries (
  sheet_id    uuid not null references public.mark_sheets (id) on delete cascade,
  part_id     uuid not null references public.exam_parts (id) on delete restrict,
  status      text not null default 'waiting' check (status in ('waiting', 'marked', 'missing')),
  marks       numeric(6, 2) check (marks >= 0),
  assigned_to uuid references public.profiles (id) on delete set null,
  -- Empty when the marker took the paper by marking it, not when someone gave it to them.
  assigned_by uuid references public.profiles (id) on delete set null,
  assigned_at timestamptz,
  marked_by   uuid references public.profiles (id) on delete set null,
  marked_at   timestamptz,
  version     integer not null default 0,
  updated_at  timestamptz not null default now(),
  primary key (sheet_id, part_id),
  check ((status = 'marked') = (marks is not null))
);
create index if not exists mark_entries_part_idx on public.mark_entries (part_id);

create table if not exists public.mark_paper_counts (
  exam_id    uuid not null references public.mark_exams (exam_id) on delete cascade,
  centre_id  uuid not null references public.centres (id) on delete cascade,
  part_id    uuid not null references public.exam_parts (id) on delete cascade,
  received   integer not null check (received between 0 and 5000),
  set_by     uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (exam_id, centre_id, part_id)
);

-- No link to the sheet, so the history outlives a student taken off the exam.
create table if not exists public.mark_entry_log (
  id         bigint generated always as identity primary key,
  sheet_id   uuid not null,
  part_id    uuid not null,
  old_status text not null,
  old_marks  numeric(6, 2),
  new_status text not null,
  new_marks  numeric(6, 2),
  changed_by uuid references public.profiles (id) on delete set null,
  changed_at timestamptz not null default now()
);
create index if not exists mark_entry_log_sheet_idx on public.mark_entry_log (sheet_id, id);

alter table public.mark_exams enable row level security;
alter table public.mark_sheets enable row level security;
alter table public.mark_entries enable row level security;
alter table public.mark_paper_counts enable row level security;
alter table public.mark_entry_log enable row level security;
revoke all on table public.mark_exams, public.mark_sheets, public.mark_entries, public.mark_paper_counts, public.mark_entry_log
  from public, anon, authenticated;
grant select on table public.mark_exams, public.mark_sheets, public.mark_entries, public.mark_paper_counts, public.mark_entry_log
  to authenticated;

drop policy if exists "mark_exams: marking staff read" on public.mark_exams;
create policy "mark_exams: marking staff read" on public.mark_exams
  for select to authenticated using ((select public.mark_can_open()));
drop policy if exists "mark_sheets: marking staff read" on public.mark_sheets;
create policy "mark_sheets: marking staff read" on public.mark_sheets
  for select to authenticated using ((select public.mark_can_open()));
drop policy if exists "mark_entries: marking staff read" on public.mark_entries;
create policy "mark_entries: marking staff read" on public.mark_entries
  for select to authenticated using ((select public.mark_can_open()));
drop policy if exists "mark_paper_counts: marking staff read" on public.mark_paper_counts;
create policy "mark_paper_counts: marking staff read" on public.mark_paper_counts
  for select to authenticated using ((select public.mark_can_open()));
drop policy if exists "mark_entry_log: marking staff read" on public.mark_entry_log;
create policy "mark_entry_log: marking staff read" on public.mark_entry_log
  for select to authenticated using ((select public.mark_can_open()));

-- -----------------------------------------------------------------------------
-- 2. Triggers
-- -----------------------------------------------------------------------------
-- Full marks never go below a saved mark. Student results has its own guard
-- (exam_parts_guard_max), which stays as it is.
create or replace function public.guard_mark_exam_part_max()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.max_marks < old.max_marks
     and exists (select 1 from public.mark_entries e where e.part_id = new.id and e.marks > new.max_marks) then
    raise exception 'Some students already have more than % marks for %.', trim_scale(new.max_marks), new.name
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists exam_parts_guard_mark_max on public.exam_parts;
create trigger exam_parts_guard_mark_max
  before update of max_marks on public.exam_parts
  for each row execute function public.guard_mark_exam_part_max();

create or replace function public.log_mark_entry()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.mark_entry_log (sheet_id, part_id, old_status, old_marks, new_status, new_marks, changed_by)
  values (new.sheet_id, new.part_id, old.status, old.marks, new.status, new.marks, (select auth.uid()));
  return null;
end;
$$;

drop trigger if exists mark_entries_audit_log on public.mark_entries;
create trigger mark_entries_audit_log
  after update on public.mark_entries
  for each row
  when (old.status is distinct from new.status or old.marks is distinct from new.marks)
  execute function public.log_mark_entry();

-- -----------------------------------------------------------------------------
-- 3. Who can enter marks
-- -----------------------------------------------------------------------------
-- Whether papers can be given to this person. For the person asking, use has_page().
create or replace function public.mark_can_enter(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when p.is_admin and p.is_main_admin then true
      when p.is_admin then
        'edit' in (coalesce(p.page_access ->> 'marks', 'edit'), coalesce(p.page_access ->> 'student_details', 'edit'))
      else 'edit' in (coalesce(p.page_access ->> 'marks', ''), coalesce(p.page_access ->> 'student_details', ''))
    end
    from public.profiles p
    where p.id = p_user and p.is_active
  ), false);
$$;

-- Refuses anyone who may not enter marks.
create or replace function public.mark_require_entry()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.has_page('marks', true) or public.mark_is_operator()) then
    raise exception 'You are not allowed to enter marks.' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.mark_require_operator()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.mark_is_operator() then
    raise exception 'Only an Operator can do this.' using errcode = '42501';
  end if;
end;
$$;

-- Holds the exam while something changes on it and gives its name. Saving marks
-- holds it together with others. Locking and giving papers out (p_alone) wait their turn.
create or replace function public.mark_hold_exam(p_exam uuid, p_alone boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state text;
  v_name text;
begin
  if p_alone then
    select x.state into v_state from public.mark_exams x where x.exam_id = p_exam for update;
  else
    select x.state into v_state from public.mark_exams x where x.exam_id = p_exam for share;
  end if;
  if v_state is null then
    raise exception 'This exam is not open for marking.' using errcode = 'P0001';
  end if;
  select e.name into v_name from public.exams e where e.id = p_exam;
  if v_state = 'locked' then
    raise exception '% is locked.', v_name using errcode = 'P0001';
  end if;
  return v_name;
end;
$$;

-- People on the marking team: whoever can enter marks, has a marking role, or
-- has already marked something (so every mark can be named). Emails stay out.
create or replace function public.mark_team()
returns table (
  id uuid, full_name text, avatar_path text, role_names text[], marking_role boolean, can_edit boolean, days_off jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  with today as (select (now() at time zone 'Asia/Colombo')::date as d),
  seen as (
    select e.assigned_to as id from public.mark_entries e
    union select e.marked_by from public.mark_entries e
    union select l.changed_by from public.mark_entry_log l
  ),
  people as (
    select p.id, coalesce(nullif(btrim(p.full_name), ''), 'A member') as full_name, p.avatar_path, p.is_active,
      public.mark_can_enter(p.id) as can_edit,
      r.names, coalesce(r.marking, false) as marking
    from public.profiles p
    left join lateral (
      select array_agg(ro.name order by ro.name) as names,
        bool_or(ro.name ilike '%marking%' or exists (
          select 1 from public.rate_items ri where ri.role_id = ro.id and ri.name ilike '%paper marking%'
        )) as marking
      from public.member_roles mr join public.roles ro on ro.id = mr.role_id
      where mr.user_id = p.id
    ) r on true
  )
  select p.id, p.full_name, p.avatar_path, coalesce(p.names, '{}'), p.marking, p.can_edit,
    coalesce((
      select jsonb_agg(jsonb_build_object('from', d.day_from, 'to', d.day_to) order by d.day_from)
      from public.member_days_off d, today t
      where d.user_id = p.id and d.day_to >= t.d and d.day_from < t.d + 14
        and (select public.mark_is_operator())
    ), '[]'::jsonb)
  from people p
  where (select public.mark_can_open())
    and (p.can_edit or (p.marking and p.is_active) or p.id in (select s.id from seen s))
  order by p.marking desc, p.full_name, p.id;
$$;

-- -----------------------------------------------------------------------------
-- 4. Open, change and lock an exam
--    p_grades: [{ "grade": "A", "min": 75 }, …] from the best to the lowest.
--    p_parts:  [{ "id": …, "max": 50 }, …] the full marks to set.
-- -----------------------------------------------------------------------------
create or replace function public.mark_exam_open(p_exam uuid, p_pass numeric, p_grades jsonb, p_parts jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_new boolean;
  part record;
begin
  perform public.mark_require_operator();
  select e.name into v_name from public.exams e where e.id = p_exam;
  if v_name is null then
    raise exception 'This exam no longer exists.' using errcode = 'P0001';
  end if;
  if p_pass is null or p_pass not between 0 and 100 then
    raise exception 'The pass mark must be between 0 and 100.' using errcode = 'P0001';
  end if;
  if coalesce(jsonb_typeof(p_grades), '') <> 'array' or jsonb_array_length(p_grades) not between 2 and 10 or exists (
    select 1
    from (
      select g.value ->> 'grade' as grade, g.value -> 'min' as min,
        lag(g.value -> 'min') over (order by g.ordinality) as before,
        g.ordinality = count(*) over () as last
      from jsonb_array_elements(p_grades) with ordinality g
    ) x
    where coalesce(x.grade, '') !~ '^[A-Z][A-Z+-]{0,2}$'
      or coalesce(jsonb_typeof(x.min), '') <> 'number'
      or x.before <= x.min
      or (x.min #>> '{}')::numeric not between 0 and 100
      or (x.last and x.min <> '0'::jsonb)
  ) then
    raise exception 'Check the grades. The lowest one must start at 0.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.exam_parts p where p.exam_id = p_exam) then
    raise exception 'Add the papers of % in Batches & exams first.', v_name using errcode = 'P0001';
  end if;

  v_new := not exists (select 1 from public.mark_exams x where x.exam_id = p_exam);
  if not v_new then
    perform public.mark_hold_exam(p_exam, true);
  end if;

  for part in select x.id, x.max from jsonb_to_recordset(coalesce(p_parts, '[]'::jsonb)) as x(id uuid, max numeric) loop
    if not exists (select 1 from public.exam_parts p where p.id = part.id and p.exam_id = p_exam) then
      raise exception 'A part is not in %.', v_name using errcode = 'P0001';
    end if;
    if part.max is null or part.max <= 0 or part.max > 1000 then
      raise exception 'Full marks must be between 1 and 1,000.' using errcode = 'P0001';
    end if;
    update public.exam_parts set max_marks = part.max where id = part.id and max_marks <> part.max;
  end loop;

  insert into public.mark_exams as x (exam_id, pass_percent, grades, opened_by)
  values (p_exam, p_pass, p_grades, (select auth.uid()))
  on conflict (exam_id) do update
    set pass_percent = excluded.pass_percent, grades = excluded.grades, updated_at = now();

  perform public.write_activity(case when v_new then 'marks.opened' else 'marks.changed' end, 'exam', p_exam::text, null,
    case when v_new then 'Opened ' || v_name || ' for marking' else 'Changed the marking settings of ' || v_name end,
    jsonb_build_object('pass', p_pass, 'grades', p_grades, 'parts', p_parts));
end;
$$;

create or replace function public.mark_exam_lock(p_exam uuid, p_locked boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state text;
  v_name text;
  n integer;
begin
  perform public.mark_require_operator();
  select x.state into v_state from public.mark_exams x where x.exam_id = p_exam for update;
  if v_state is null then
    raise exception 'This exam is not open for marking.' using errcode = 'P0001';
  end if;
  if (v_state = 'locked') = p_locked then
    return;
  end if;
  if p_locked then
    select count(*) into n
    from public.mark_sheets s
    join public.exam_parts p on p.exam_id = s.exam_id
    left join public.mark_entries e on e.sheet_id = s.id and e.part_id = p.id
    where s.exam_id = p_exam and coalesce(e.status, 'waiting') = 'waiting';
    if n > 0 then
      raise exception '%', case when n = 1 then '1 paper is still waiting.' else n || ' papers are still waiting.' end
        using errcode = 'P0001';
    end if;
  end if;
  update public.mark_exams
  set state = case when p_locked then 'locked' else 'open' end,
      locked_by = case when p_locked then (select auth.uid()) end,
      locked_at = case when p_locked then now() end,
      updated_at = now()
  where exam_id = p_exam;
  select e.name into v_name from public.exams e where e.id = p_exam;
  perform public.write_activity(case when p_locked then 'marks.locked' else 'marks.unlocked' end, 'exam', p_exam::text, null,
    case when p_locked then 'Locked the marks of ' else 'Unlocked the marks of ' end || v_name);
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Students on the exam
-- -----------------------------------------------------------------------------
create or replace function public.mark_sheets_add(p_exam uuid, p_students uuid[], p_centre uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  perform public.mark_require_operator();
  perform public.mark_hold_exam(p_exam, false);
  if coalesce(cardinality(p_students), 0) > 5000 then
    raise exception 'Add up to 5,000 students at a time.' using errcode = 'P0001';
  end if;
  insert into public.mark_sheets (exam_id, student_id, centre_id, added_by)
  select p_exam, s.id, coalesce(p_centre, s.centre_id), (select auth.uid())
  from public.mark_students s
  where s.id = any (p_students)
  order by s.id
  on conflict (exam_id, student_id) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- A student with a paper who is not in the list. Saved as "To check" for an
-- Operator. A known ID gives the student who already has it.
create or replace function public.mark_student_add(p_exam uuid, p_name text, p_no text, p_centre uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_no text := nullif(upper(btrim(coalesce(p_no, ''))), '');
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_year integer;
  v_id uuid;
begin
  perform public.mark_require_entry();
  perform public.mark_hold_exam(p_exam, false);
  if v_no !~ '^[0-9A-Z][0-9A-Z/-]{0,29}$' then
    raise exception 'The ID can only have letters, numbers, / and -.' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext('mark_students'));
  select s.id into v_id from public.mark_students s where s.student_no = v_no;
  if v_id is null then
    if v_name = '' then
      raise exception 'Enter the name.' using errcode = 'P0001';
    end if;
    if char_length(v_name) > 180 then
      raise exception 'The name is too long.' using errcode = 'P0001';
    end if;
    -- "2027 A/L" is 2027. An exam without a year in its batch takes the year it is held in.
    select coalesce(substring(b.name from '20[234][0-9]')::integer, extract(year from coalesce(e.exam_date, now()))::integer)
    into v_year
    from public.exams e join public.batches b on b.id = e.batch_id
    where e.id = p_exam;
    insert into public.mark_students (student_no, full_name, exam_year, centre_id, to_check, created_by)
    values (v_no, v_name, v_year, p_centre, true, (select auth.uid()))
    returning id into v_id;
  end if;
  insert into public.mark_sheets (exam_id, student_id, centre_id, added_by)
  values (p_exam, v_id, p_centre, (select auth.uid()))
  on conflict (exam_id, student_id) do nothing;
  return v_id;
end;
$$;

-- Set the hall or the remark of one or more students. A row without
-- "centre_id" or without "remarks" leaves that one as it is.
create or replace function public.mark_sheet_set(p_exam uuid, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
begin
  perform public.mark_require_entry();
  if coalesce(jsonb_typeof(p_rows), '') <> 'array' or jsonb_array_length(p_rows) > 1000 then
    raise exception 'Send up to 1,000 students at a time.' using errcode = 'P0001';
  end if;
  perform public.mark_hold_exam(p_exam, false);
  for r in
    select s.id, x.value as v
    from jsonb_array_elements(p_rows) x
    join public.mark_students s on s.id = (x.value ->> 'student_id')::uuid
    order by s.id
  loop
    if char_length(btrim(r.v ->> 'remarks')) > 300 then
      raise exception 'A remark can have up to 300 letters.' using errcode = 'P0001';
    end if;
    insert into public.mark_sheets as m (exam_id, student_id, centre_id, remarks, added_by)
    values (p_exam, r.id, (r.v ->> 'centre_id')::uuid, btrim(coalesce(r.v ->> 'remarks', '')), (select auth.uid()))
    on conflict (exam_id, student_id) do update
      set centre_id = case when r.v ? 'centre_id' then excluded.centre_id else m.centre_id end,
          remarks = case when r.v ? 'remarks' then excluded.remarks else m.remarks end,
          updated_at = now();
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Take a student off the exam, only while nothing is marked.
create or replace function public.mark_sheet_remove(p_sheet uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.mark_sheets;
begin
  perform public.mark_require_entry();
  select * into s from public.mark_sheets where id = p_sheet;
  if s.id is null then
    return;
  end if;
  perform public.mark_hold_exam(s.exam_id, true);
  if not public.mark_is_operator() and s.added_by is distinct from (select auth.uid()) then
    raise exception 'Only an Operator can take this student off the exam.' using errcode = '42501';
  end if;
  if exists (select 1 from public.mark_entries e where e.sheet_id = p_sheet and e.status <> 'waiting') then
    raise exception 'This student already has marks.' using errcode = 'P0001';
  end if;
  delete from public.mark_sheets where id = p_sheet;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Save marks. Every row gets its own answer, so one bad mark never stops
--    the others:
--      saved      stored (or already stored, when a lost answer is sent again)
--      clash      someone changed it since; nothing is written, theirs comes back
--      not_yours  the paper is given to another marker
--      refused    "reason" says why
--    "version" is the version the marker had on screen.
-- -----------------------------------------------------------------------------
create or replace function public.mark_save(p_exam uuid, p_rows jsonb)
returns table (
  student_id uuid, part_id uuid, sheet_id uuid, status text, marks numeric, version integer,
  result text, reason text, by_name text
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  me uuid := (select auth.uid());
  operator boolean := public.mark_is_operator();
  v_state text;
  v_name text;
  r record;
  e public.mark_entries;
  v_max numeric;
  v_centre uuid;
begin
  perform public.mark_require_entry();
  if coalesce(jsonb_typeof(p_rows), '') <> 'array' or jsonb_array_length(p_rows) > 200 then
    raise exception 'Send up to 200 marks at a time.' using errcode = 'P0001';
  end if;
  -- Locking the exam waits for this, and this waits for locking.
  select x.state into v_state from public.mark_exams x where x.exam_id = p_exam for share;
  if v_state is null then
    raise exception 'This exam is not open for marking.' using errcode = 'P0001';
  end if;
  select x.name into v_name from public.exams x where x.id = p_exam;

  -- In one order for everyone, so two saves never wait for each other.
  for r in
    select x.* from jsonb_to_recordset(p_rows) as x(
      student_id uuid, part_id uuid, status text, marks numeric, version integer, centre_id uuid
    )
    order by x.student_id, x.part_id
  loop
    student_id := r.student_id;
    part_id := r.part_id;
    sheet_id := null;
    status := r.status;
    marks := r.marks;
    version := r.version;
    result := 'refused';
    reason := null;
    by_name := null;

    select p.max_marks into v_max from public.exam_parts p where p.id = r.part_id and p.exam_id = p_exam;
    reason := case
      when v_state = 'locked' then v_name || ' is locked'
      when v_max is null then 'This part is not in ' || v_name
      when r.status in ('missing', 'waiting') and r.marks is not null then 'A paper they did not write cannot have a mark'
      when r.status in ('missing', 'waiting') then null
      when r.status is distinct from 'marked' or r.marks is null then 'Type a mark'
      when r.marks < 0 then 'A mark cannot be below 0'
      when r.marks > v_max then 'The full marks are ' || trim_scale(v_max)
      when r.marks <> round(r.marks, 2) then 'Use up to two decimals'
    end;
    -- Held, so two entries of the student are not merged in the middle of this.
    if reason is null then
      perform 1 from public.mark_students s where s.id = r.student_id for key share;
      if not found then
        reason := 'This student is no longer in the list';
      end if;
    end if;
    if reason is not null then
      return next;
      continue;
    end if;

    select c.id into v_centre from public.centres c where c.id = r.centre_id;
    insert into public.mark_sheets as m (exam_id, student_id, centre_id, added_by)
    values (p_exam, r.student_id, v_centre, me)
    on conflict (exam_id, student_id) do update
      set centre_id = coalesce(m.centre_id, excluded.centre_id),
          updated_at = case when m.centre_id is null and excluded.centre_id is not null then now() else m.updated_at end
    returning m.id into sheet_id;

    insert into public.mark_entries (sheet_id, part_id) values (sheet_id, r.part_id) on conflict do nothing;
    select * into e from public.mark_entries x where x.sheet_id = mark_save.sheet_id and x.part_id = r.part_id for update;

    if e.status = r.status and e.marks is not distinct from r.marks then
      result := 'saved';
    elsif not operator and e.assigned_to <> me then
      result := 'not_yours';
      by_name := public.profile_name(e.assigned_to);
    elsif e.version is distinct from r.version then
      result := 'clash';
      by_name := public.profile_name(e.marked_by);
    else
      update public.mark_entries x
      set status = r.status,
          marks = r.marks,
          version = x.version + 1,
          marked_by = case when r.status <> 'waiting' then me end,
          marked_at = case when r.status <> 'waiting' then now() end,
          -- Marking a free paper takes it. Clearing that mark gives it back.
          assigned_to = case
            when r.status = 'marked' then coalesce(x.assigned_to, me)
            when r.status = 'waiting' and x.assigned_by is null then null
            else x.assigned_to end,
          updated_at = now()
      where x.sheet_id = mark_save.sheet_id and x.part_id = r.part_id
      returning x.* into e;
      result := 'saved';
      if v_centre is not null then
        update public.mark_students s set centre_id = v_centre, updated_at = now()
        where s.id = r.student_id and s.centre_id is null;
      end if;
    end if;
    status := e.status;
    marks := e.marks;
    version := e.version;
    return next;
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Give papers to markers. Only papers still waiting change hands.
-- -----------------------------------------------------------------------------
-- Tells a marker once an hour at most, however many papers they are given.
create or replace function public.mark_notify_given(p_user uuid, p_exam uuid, p_name text)
returns void
language sql
security definer
set search_path = ''
as $$
  select public.notify(p_user, 'marks.given', 'You have papers to mark in ' || p_name,
    'Open the Marks desk to see your students.', '/admin/marks?exam=' || p_exam,
    'marks.given:' || p_exam || ':' || to_char(now(), 'YYYYMMDDHH24'))
  where p_user is distinct from (select auth.uid());
$$;

-- p_user null takes the papers back.
create or replace function public.mark_assign(p_exam uuid, p_parts uuid[], p_students uuid[], p_user uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  n integer;
begin
  perform public.mark_require_operator();
  v_name := public.mark_hold_exam(p_exam, true);
  if p_user is not null and not public.mark_can_enter(p_user) then
    raise exception '% cannot enter marks. Give them the Marks desk page first.', coalesce(public.profile_name(p_user), 'This member')
      using errcode = 'P0001';
  end if;
  insert into public.mark_entries as e (sheet_id, part_id, assigned_to, assigned_by, assigned_at)
  select s.id, p.id, p_user, case when p_user is not null then (select auth.uid()) end, case when p_user is not null then now() end
  from public.mark_sheets s
  join public.exam_parts p on p.exam_id = s.exam_id and p.id = any (p_parts)
  where s.exam_id = p_exam and s.student_id = any (p_students)
    and (p_user is not null or exists (select 1 from public.mark_entries x where x.sheet_id = s.id and x.part_id = p.id))
  on conflict (sheet_id, part_id) do update
    set assigned_to = excluded.assigned_to, assigned_by = excluded.assigned_by,
        assigned_at = excluded.assigned_at, updated_at = now()
    where e.status = 'waiting' and e.assigned_to is distinct from excluded.assigned_to;
  get diagnostics n = row_count;
  if n > 0 and p_user is not null then
    perform public.mark_notify_given(p_user, p_exam, v_name);
  end if;
  return n;
end;
$$;

-- Split the free papers between markers, in Student ID order, so a pile divides
-- by hand. With two parts, one student's papers stay together.
-- p_counts gives each marker a chosen number; without it everyone gets the same.
create or replace function public.mark_share(
  p_exam uuid, p_parts uuid[], p_users uuid[], p_centre uuid default null, p_counts integer[] default null
)
returns table (user_id uuid, given integer, students uuid[])
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_name text;
  v_bad text;
  v_parts uuid[];
  v_free uuid[];
  v_people integer := coalesce(cardinality(p_users), 0);
  v_total integer;
  v_start integer := 1;
begin
  perform public.mark_require_operator();
  v_name := public.mark_hold_exam(p_exam, true);
  select array_agg(p.id) into v_parts from public.exam_parts p where p.exam_id = p_exam and p.id = any (p_parts);
  if v_parts is null then
    raise exception 'Choose a paper to share out.' using errcode = 'P0001';
  end if;
  if v_people = 0 or v_people > 50 or v_people <> (select count(distinct u) from unnest(p_users) u) then
    raise exception 'Choose who marks.' using errcode = 'P0001';
  end if;
  select coalesce(public.profile_name(u), 'This member') into v_bad from unnest(p_users) u where not public.mark_can_enter(u) limit 1;
  if v_bad is not null then
    raise exception '% cannot enter marks. Give them the Marks desk page first.', v_bad using errcode = 'P0001';
  end if;

  select coalesce(array_agg(s.student_id order by st.student_no nulls last, st.full_name, st.id), '{}')
  into v_free
  from public.mark_sheets s
  join public.mark_students st on st.id = s.student_id
  where s.exam_id = p_exam
    and (p_centre is null or s.centre_id = p_centre)
    and not exists (
      select 1 from public.mark_entries e
      where e.sheet_id = s.id and e.part_id = any (v_parts) and (e.status <> 'waiting' or e.assigned_to is not null)
    );
  v_total := cardinality(v_free);

  if p_counts is not null then
    if cardinality(p_counts) <> v_people or exists (select 1 from unnest(p_counts) c where c is null or c < 0) then
      raise exception 'Type a number for each marker.' using errcode = 'P0001';
    end if;
    if (select sum(c) from unnest(p_counts) c) > v_total then
      raise exception 'There % only % to share out.', case when v_total = 1 then 'is' else 'are' end,
        case when v_total = 1 then '1 student' else v_total || ' students' end using errcode = 'P0001';
    end if;
  end if;

  for i in 1 .. v_people loop
    given := case when p_counts is not null then p_counts[i]
      else v_total / v_people + case when i <= v_total % v_people then 1 else 0 end end;
    continue when given = 0;
    user_id := p_users[i];
    students := v_free[v_start : v_start + given - 1];
    v_start := v_start + given;
    perform public.mark_assign(p_exam, v_parts, students, user_id);
    return next;
  end loop;
end;
$$;

-- How many papers arrived from a hall. null removes the number.
create or replace function public.mark_count_set(p_exam uuid, p_centre uuid, p_part uuid, p_received integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.mark_require_operator();
  perform public.mark_hold_exam(p_exam, false);
  if p_received is null then
    delete from public.mark_paper_counts where exam_id = p_exam and centre_id = p_centre and part_id = p_part;
    return;
  end if;
  if p_received not between 0 and 5000 then
    raise exception 'Type a number between 0 and 5,000.' using errcode = 'P0001';
  end if;
  insert into public.mark_paper_counts (exam_id, centre_id, part_id, received, set_by)
  select p_exam, c.id, p.id, p_received, (select auth.uid())
  from public.centres c, public.exam_parts p
  where c.id = p_centre and p.id = p_part and p.exam_id = p_exam
  on conflict (exam_id, centre_id, part_id) do update
    set received = excluded.received, set_by = excluded.set_by, updated_at = now();
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. What changed since the last look. It looks 5 seconds further back, so a
--    save that was still running then is not missed. "sheets_key" changes when a
--    student is added, taken off or merged.
-- -----------------------------------------------------------------------------
create or replace function public.mark_changes(p_exam uuid, p_since timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from timestamptz := coalesce(p_since - interval '5 seconds', '-infinity');
begin
  if not public.mark_can_open() then
    raise exception 'You are not allowed to see marks.' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'now', now(), 'state', x.state, 'pass_percent', x.pass_percent, 'grades', x.grades,
      'parts', (select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'max', p.max_marks) order by p.sort_order, p.name)
                from public.exam_parts p where p.exam_id = p_exam),
      'sheets', coalesce((
        select jsonb_agg(jsonb_build_object('id', s.id, 'student_id', s.student_id, 'centre_id', s.centre_id, 'remarks', s.remarks,
          'added_by', s.added_by))
        from public.mark_sheets s where s.exam_id = p_exam and s.updated_at > v_from), '[]'::jsonb),
      'entries', coalesce((
        select jsonb_agg(jsonb_build_object(
          'sheet_id', e.sheet_id, 'part_id', e.part_id, 'status', e.status, 'marks', e.marks, 'version', e.version,
          'assigned_to', e.assigned_to, 'assigned_by', e.assigned_by, 'assigned_at', e.assigned_at,
          'marked_by', e.marked_by, 'marked_at', e.marked_at))
        from public.mark_entries e join public.mark_sheets s on s.id = e.sheet_id
        where s.exam_id = p_exam and e.updated_at > v_from), '[]'::jsonb),
      'counts', coalesce((
        select jsonb_agg(jsonb_build_object('centre_id', c.centre_id, 'part_id', c.part_id, 'received', c.received))
        from public.mark_paper_counts c where c.exam_id = p_exam), '[]'::jsonb),
      'sheets_key', (select md5(coalesce(string_agg(s.id::text || s.student_id::text, ',' order by s.id), ''))
                     from public.mark_sheets s where s.exam_id = p_exam))
    from public.mark_exams x
    where x.exam_id = p_exam
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 9. Joining two entries of one student now moves their marks too
--    (the rest is the same as in migration 093)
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
  v_both text;
begin
  if not public.mark_is_operator() then
    raise exception 'You are not allowed to merge students.' using errcode = '42501';
  end if;
  if p_from = p_into then
    raise exception 'Choose two different students.' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext('mark_students'));
  -- Held, so no mark is saved for either of them in the middle of this.
  perform 1 from public.mark_students s where s.id in (p_from, p_into) order by s.id for update;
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

  -- On the same exam twice: the entry with nothing marked makes way for the other.
  delete from public.mark_sheets s
  where s.student_id in (p_from, p_into)
    and s.remarks = ''
    and not exists (select 1 from public.mark_entries e where e.sheet_id = s.id and e.status <> 'waiting')
    and exists (
      select 1 from public.mark_sheets o
      where o.exam_id = s.exam_id and o.student_id in (p_from, p_into) and o.id <> s.id
        and (s.student_id = p_from or o.remarks <> ''
             or exists (select 1 from public.mark_entries e where e.sheet_id = o.id and e.status <> 'waiting'))
    );
  select string_agg(e.name, ', ' order by e.name) into v_both
  from public.mark_sheets s
  join public.mark_sheets o on o.exam_id = s.exam_id and o.student_id = p_into
  join public.exams e on e.id = s.exam_id
  where s.student_id = p_from;
  if v_both is not null then
    raise exception 'Both entries have marks in %. Clear one of them first.', v_both using errcode = 'P0001';
  end if;
  update public.mark_sheets set student_id = p_into, updated_at = now() where student_id = p_from;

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
-- 10. Who may call what
-- -----------------------------------------------------------------------------
revoke all on function
  public.guard_mark_exam_part_max(),
  public.log_mark_entry(),
  public.mark_can_enter(uuid),
  public.mark_require_entry(),
  public.mark_require_operator(),
  public.mark_hold_exam(uuid, boolean),
  public.mark_notify_given(uuid, uuid, text),
  public.mark_team(),
  public.mark_exam_open(uuid, numeric, jsonb, jsonb),
  public.mark_exam_lock(uuid, boolean),
  public.mark_sheets_add(uuid, uuid[], uuid),
  public.mark_student_add(uuid, text, text, uuid),
  public.mark_sheet_set(uuid, jsonb),
  public.mark_sheet_remove(uuid),
  public.mark_save(uuid, jsonb),
  public.mark_assign(uuid, uuid[], uuid[], uuid),
  public.mark_share(uuid, uuid[], uuid[], uuid, integer[]),
  public.mark_count_set(uuid, uuid, uuid, integer),
  public.mark_changes(uuid, timestamptz),
  public.mark_student_merge(uuid, uuid)
from public, anon, authenticated;
grant execute on function
  public.mark_team(),
  public.mark_exam_open(uuid, numeric, jsonb, jsonb),
  public.mark_exam_lock(uuid, boolean),
  public.mark_sheets_add(uuid, uuid[], uuid),
  public.mark_student_add(uuid, text, text, uuid),
  public.mark_sheet_set(uuid, jsonb),
  public.mark_sheet_remove(uuid),
  public.mark_save(uuid, jsonb),
  public.mark_assign(uuid, uuid[], uuid[], uuid),
  public.mark_share(uuid, uuid[], uuid[], uuid, integer[]),
  public.mark_count_set(uuid, uuid, uuid, integer),
  public.mark_changes(uuid, timestamptz),
  public.mark_student_merge(uuid, uuid)
to authenticated;
