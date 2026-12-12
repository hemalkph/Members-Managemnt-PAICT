-- =============================================================================
-- 096: Results on the Marks desk
-- 1. One student across the exams, with their place and the average of everyone.
-- 2. A second look at some of the marks. An Operator types the mark on the paper
--    without seeing the saved one. A correction keeps the marker's name on the
--    paper, so what the marker is paid for does not change.
-- Safe to run twice.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. One student across exams
--    The opened exams of their exam year, and any other exam they are on.
--    The totals and places follow the same rules as lib/marks/score.ts.
-- -----------------------------------------------------------------------------
create or replace function public.mark_student_progress(p_student uuid)
returns table (
  exam_id uuid, name text, exam_date date, grades jsonb, max_marks numeric, on_exam boolean,
  marked integer, waiting integer, total numeric, place integer, students integer, average numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.mark_can_open() then
    raise exception 'You are not allowed to see marks.' using errcode = '42501';
  end if;
  return query
  with shown as (
    select x.exam_id, e.name, e.exam_date, x.grades, p.max_marks, p.parts
    from public.mark_exams x
    join public.exams e on e.id = x.exam_id
    join public.batches b on b.id = e.batch_id
    cross join lateral (
      select sum(ep.max_marks) as max_marks, count(*) as parts from public.exam_parts ep where ep.exam_id = x.exam_id
    ) p
    where exists (select 1 from public.mark_sheets s where s.exam_id = x.exam_id and s.student_id = p_student)
       or coalesce(substring(b.name from '20[234][0-9]')::integer, extract(year from e.exam_date)::integer)
          = (select st.exam_year from public.mark_students st where st.id = p_student)
  ),
  sheets as (
    select s.exam_id, s.student_id,
      count(*) filter (where n.status = 'marked') as marked,
      count(*) filter (where n.status in ('marked', 'missing')) as decided,
      sum(n.marks) filter (where n.status = 'marked') as total
    from public.mark_sheets s
    left join public.mark_entries n on n.sheet_id = s.id
    where s.exam_id in (select w.exam_id from shown w)
    group by s.id
  ),
  finals as (
    select s.exam_id, s.student_id, s.total, rank() over (partition by s.exam_id order by s.total desc) as place
    from sheets s join shown w on w.exam_id = s.exam_id
    where s.marked > 0 and s.decided = w.parts
  )
  select w.exam_id, w.name, w.exam_date, w.grades, w.max_marks, m.student_id is not null,
    coalesce(m.marked, 0)::integer, (case when m.student_id is null then 0 else w.parts - m.decided end)::integer,
    f.total, f.place::integer, a.students::integer, round(a.average, 2)
  from shown w
  left join sheets m on m.exam_id = w.exam_id and m.student_id = p_student
  left join finals f on f.exam_id = w.exam_id and f.student_id = p_student
  cross join lateral (
    select count(*) as students, avg(o.total) as average from finals o where o.exam_id = w.exam_id
  ) a
  order by w.exam_date nulls last, w.name;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Second check
-- -----------------------------------------------------------------------------
-- The last check of a paper. It counts while entry_version is still the version of the mark.
create table if not exists public.mark_checks (
  sheet_id      uuid not null references public.mark_sheets (id) on delete cascade,
  part_id       uuid not null references public.exam_parts (id) on delete restrict,
  entry_version integer not null,
  saved_marks   numeric(6, 2) not null,
  check_marks   numeric(6, 2) not null check (check_marks >= 0),
  corrected     boolean not null default false,
  marked_by     uuid references public.profiles (id) on delete set null,
  checked_by    uuid references public.profiles (id) on delete set null,
  checked_at    timestamptz not null default now(),
  primary key (sheet_id, part_id)
);
create index if not exists mark_checks_part_idx on public.mark_checks (part_id);
alter table public.mark_checks enable row level security;
revoke all on table public.mark_checks from public, anon, authenticated;
grant select on table public.mark_checks to authenticated;
drop policy if exists "mark_checks: operators read" on public.mark_checks;
create policy "mark_checks: operators read" on public.mark_checks
  for select to authenticated using ((select public.mark_is_operator()));

create or replace function public.mark_check_save(p_sheet uuid, p_part uuid, p_marks numeric)
returns table (agrees boolean, saved_marks numeric, version integer)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  me uuid := (select auth.uid());
  v_exam uuid;
  v_max numeric;
  e public.mark_entries;
begin
  perform public.mark_require_operator();
  select s.exam_id into v_exam from public.mark_sheets s where s.id = p_sheet;
  if v_exam is null then
    raise exception 'This student is no longer on the exam.' using errcode = 'P0001';
  end if;
  perform public.mark_hold_exam(v_exam, false);
  select * into e from public.mark_entries n where n.sheet_id = p_sheet and n.part_id = p_part for update;
  if e.status is distinct from 'marked' then
    raise exception 'This paper is not marked.' using errcode = 'P0001';
  end if;
  if e.marked_by = me then
    raise exception 'Someone else must check the papers you marked.' using errcode = 'P0001';
  end if;
  if p_marks is null or p_marks < 0 then
    raise exception 'Type the mark on the paper.' using errcode = 'P0001';
  end if;
  select p.max_marks into v_max from public.exam_parts p where p.id = p_part;
  if p_marks > v_max then
    raise exception 'The full marks are %.', trim_scale(v_max) using errcode = 'P0001';
  end if;
  if p_marks <> round(p_marks, 2) then
    raise exception 'Use up to two decimals.' using errcode = 'P0001';
  end if;

  insert into public.mark_checks as c
    (sheet_id, part_id, entry_version, saved_marks, check_marks, marked_by, checked_by)
  values (p_sheet, p_part, e.version, e.marks, p_marks, e.marked_by, me)
  on conflict (sheet_id, part_id) do update
    set corrected = c.corrected and c.entry_version = excluded.entry_version,
        entry_version = excluded.entry_version,
        saved_marks = excluded.saved_marks,
        check_marks = excluded.check_marks,
        marked_by = excluded.marked_by,
        checked_by = excluded.checked_by,
        checked_at = now();
  return query select e.marks = p_marks, e.marks, e.version;
end;
$$;

-- Saves the mark of the caller's own check. The marker stays the marker. The history names the caller.
create or replace function public.mark_check_fix(p_sheet uuid, p_part uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_exam uuid;
  v_version integer;
  c public.mark_checks;
begin
  perform public.mark_require_operator();
  select s.exam_id into v_exam from public.mark_sheets s where s.id = p_sheet;
  if v_exam is null then
    raise exception 'This student is no longer on the exam.' using errcode = 'P0001';
  end if;
  perform public.mark_hold_exam(v_exam, false);
  -- The mark first, then its check, in the same order as mark_check_save().
  perform 1 from public.mark_entries n where n.sheet_id = p_sheet and n.part_id = p_part for update;
  select * into c from public.mark_checks k
  where k.sheet_id = p_sheet and k.part_id = p_part and k.checked_by = (select auth.uid()) for update;
  update public.mark_entries n
  set marks = c.check_marks, version = n.version + 1, updated_at = now()
  where n.sheet_id = p_sheet and n.part_id = p_part and n.status = 'marked'
    and n.version = c.entry_version and n.marks <> c.check_marks
  returning n.version into v_version;
  if v_version is null then
    raise exception 'Check this paper again first.' using errcode = 'P0001';
  end if;
  update public.mark_checks k set corrected = true, entry_version = v_version
  where k.sheet_id = p_sheet and k.part_id = p_part;
  return v_version;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Who may call what
-- -----------------------------------------------------------------------------
revoke all on function
  public.mark_student_progress(uuid),
  public.mark_check_save(uuid, uuid, numeric),
  public.mark_check_fix(uuid, uuid)
from public, anon, authenticated;
grant execute on function
  public.mark_student_progress(uuid),
  public.mark_check_save(uuid, uuid, numeric),
  public.mark_check_fix(uuid, uuid)
to authenticated;
