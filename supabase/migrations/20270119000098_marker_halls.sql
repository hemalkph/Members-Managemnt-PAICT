-- =============================================================================
-- 098: Halls for markers
-- Safe to run twice.
--
--   mark_member_halls            The halls each marker works in. A marker enters marks only for
--                                students of those halls, or of no hall yet. An Operator marks every
--                                hall. Someone with no hall can look and cannot enter marks.
--   mark_halls_set(user, halls)  Operators. With "Operators can add markers" on, the first hall also
--                                opens the Marks desk for a member and taking the last one closes it.
--   app_settings.operators_add_markers   Off at first. Only a main admin turns it on.
--   has_page('marks')            Markers open the Marks desk without the two-step code. Admins, anyone
--                                who can see Student details, and anyone who turned two-step on still
--                                need it.
-- =============================================================================

create table if not exists public.mark_member_halls (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  centre_id  uuid not null references public.centres (id) on delete cascade,
  given_by   uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, centre_id)
);
create index if not exists mark_member_halls_centre_idx on public.mark_member_halls (centre_id);
create index if not exists mark_member_halls_given_by_idx on public.mark_member_halls (given_by);
-- Read and written only through the functions below.
alter table public.mark_member_halls enable row level security;
revoke all on public.mark_member_halls from public, anon, authenticated;

alter table public.app_settings add column if not exists operators_add_markers boolean not null default false;

-- -----------------------------------------------------------------------------
-- 1. Page access: the Marks desk without the two-step code, for markers only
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
             (p_page = 'al_results'
              or (p_page = 'marks' and coalesce(p.page_access ->> 'student_details', 'none') = 'none'))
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

-- Only main admins change page access. mark_halls_set() may change the Marks desk, and nothing else.
create or replace function public.guard_page_access()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.page_access is distinct from old.page_access
     and (select auth.uid()) is not null
     and not public.is_main_admin()
     and not (
       coalesce(current_setting('app.giving_halls', true), '') = 'on'
       and coalesce(new.page_access, '{}'::jsonb) - 'marks' = coalesce(old.page_access, '{}'::jsonb) - 'marks'
     ) then
    raise exception 'Only main admins can change page access' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Who marks where
-- -----------------------------------------------------------------------------
-- Whether someone is an Operator. For the person asking, use mark_is_operator().
create or replace function public.mark_is_operator_user(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select (p.is_admin and p.is_main_admin)
      or coalesce(p.page_access ->> 'student_details', case when p.is_admin then 'edit' end, '') = 'edit'
    from public.profiles p
    where p.id = p_user and p.is_active
  ), false);
$$;

-- The halls someone marks. null for an Operator: every hall.
create or replace function public.mark_halls_of(p_user uuid)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select case when not public.mark_is_operator_user(p_user) then
    coalesce((select array_agg(h.centre_id) from public.mark_member_halls h where h.user_id = p_user), '{}')
  end;
$$;

-- Whether papers can be given to this person.
create or replace function public.mark_can_enter(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.mark_is_operator_user(p_user) or (
    exists (select 1 from public.mark_member_halls h where h.user_id = p_user)
    and coalesce((
      select coalesce(p.page_access ->> 'marks', case when p.is_admin then 'edit' end, '') = 'edit'
      from public.profiles p
      where p.id = p_user and p.is_active
    ), false)
  );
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
  if not public.mark_is_operator()
     and not (public.has_page('marks', true)
              and exists (select 1 from public.mark_member_halls h where h.user_id = (select auth.uid()))) then
    raise exception 'You are not allowed to enter marks.' using errcode = '42501';
  end if;
end;
$$;

-- For the desk: the halls of every marker. Operators are not in it, they mark every hall.
create or replace function public.mark_marker_halls()
returns table (user_id uuid, halls uuid[])
language sql
stable
security definer
set search_path = ''
as $$
  select h.user_id, array_agg(h.centre_id)
  from public.mark_member_halls h
  where (select public.mark_can_open()) and not public.mark_is_operator_user(h.user_id)
  group by h.user_id;
$$;

-- Whether the person asking can make a member a marker, not only choose halls for one.
create or replace function public.mark_can_add_markers()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.mark_is_operator()
    and (public.is_main_admin() or coalesce((select a.operators_add_markers from public.app_settings a where a.id), false));
$$;

-- For an Operator: the members they can give halls to, and the setting.
create or replace function public.mark_halls_view()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_add boolean;
begin
  perform public.mark_require_operator();
  v_add := public.mark_can_add_markers();
  return jsonb_build_object(
    'operators_add', coalesce((select a.operators_add_markers from public.app_settings a where a.id), false),
    'can_add', v_add,
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', x.id, 'full_name', x.full_name, 'avatar_path', x.avatar_path, 'role_names', x.role_names,
        'operator', x.operator, 'read_only', x.page = 'view', 'halls', x.halls
      ) order by x.operator desc, x.full_name, x.id)
      from (
        select p.id, coalesce(nullif(btrim(p.full_name), ''), 'A member') as full_name, p.avatar_path,
          public.mark_is_operator_user(p.id) as operator,
          coalesce(p.page_access ->> 'marks', case when p.is_admin then 'edit' else 'none' end) as page,
          coalesce((select jsonb_agg(r.name order by r.name) from public.member_roles m join public.roles r on r.id = m.role_id
            where m.user_id = p.id), '[]'::jsonb) as role_names,
          coalesce((select jsonb_agg(h.centre_id) from public.mark_member_halls h where h.user_id = p.id), '[]'::jsonb) as halls
        from public.profiles p
        where p.is_active
      ) x
      where x.operator or x.page <> 'none' or v_add
    ), '[]'::jsonb)
  );
end;
$$;

-- Set the halls of one marker. Gives how many waiting papers they still have in other halls.
create or replace function public.mark_halls_set(p_user uuid, p_centres uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.profiles;
  v_name text;
  v_page text;
  v_add boolean;
  v_new uuid[];
  v_old uuid[];
  v_access jsonb;
  n integer;
begin
  perform public.mark_require_operator();
  select * into p from public.profiles where id = p_user and is_active for update;
  if p.id is null then
    raise exception 'This member is not active.' using errcode = 'P0001';
  end if;
  v_name := coalesce(public.profile_name(p_user), 'This member');
  if public.mark_is_operator_user(p_user) then
    raise exception '% is an Operator and marks every hall.', v_name using errcode = 'P0001';
  end if;
  select coalesce(array_agg(c.id order by c.id), '{}') into v_new from public.centres c where c.id = any (p_centres);
  if exists (select 1 from unnest(p_centres) x where x is null or x <> all (v_new)) then
    raise exception 'Choose a hall from the list.' using errcode = 'P0001';
  end if;
  select coalesce(array_agg(h.centre_id order by h.centre_id), '{}') into v_old
  from public.mark_member_halls h where h.user_id = p_user;

  v_add := public.mark_can_add_markers();
  v_page := coalesce(p.page_access ->> 'marks', case when p.is_admin then 'edit' else 'none' end);
  v_access := p.page_access;
  if cardinality(v_new) > 0 and v_page <> 'edit' then
    -- "Read only" was chosen by a main admin, so only a main admin changes it.
    if p.is_admin or not v_add or (v_page <> 'none' and not public.is_main_admin()) then
      raise exception '% cannot enter marks yet. A main admin gives them the Marks desk in Members.', v_name using errcode = 'P0001';
    end if;
    v_access := coalesce(p.page_access, '{}'::jsonb) || '{"marks":"edit"}'::jsonb;
  elsif cardinality(v_new) = 0 and cardinality(v_old) > 0 and v_add and not p.is_admin and v_page = 'edit' then
    v_access := nullif(p.page_access - 'marks', '{}'::jsonb);
  end if;
  if v_access is distinct from p.page_access then
    perform set_config('app.giving_halls', 'on', true);
    update public.profiles set page_access = v_access where id = p_user;
    perform set_config('app.giving_halls', '', true);
  end if;

  if v_new is distinct from v_old then
    delete from public.mark_member_halls h where h.user_id = p_user and h.centre_id <> all (v_new);
    insert into public.mark_member_halls (user_id, centre_id, given_by)
    select p_user, c, (select auth.uid()) from unnest(v_new) c
    on conflict do nothing;
    perform public.write_activity('marks.halls', 'member', p_user::text, p_user,
      case when cardinality(v_new) = 0 then 'Took the marking halls from ' || v_name
        else v_name || ' marks papers in ' || (select string_agg(c.name, ', ' order by c.sort_order, c.name) from public.centres c where c.id = any (v_new)) end,
      jsonb_build_object('before', v_old, 'after', v_new));
  end if;

  select count(*) into n
  from public.mark_entries e
  join public.mark_sheets s on s.id = e.sheet_id
  join public.mark_exams x on x.exam_id = s.exam_id
  where e.assigned_to = p_user and e.status = 'waiting' and x.state = 'open'
    and (cardinality(v_new) = 0 or s.centre_id <> all (v_new));
  return n;
end;
$$;

create or replace function public.mark_operators_add_set(p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_main_admin() then
    raise exception 'Only a main admin can change this.' using errcode = '42501';
  end if;
  if p_on is null then
    raise exception 'Choose on or off.' using errcode = 'P0001';
  end if;
  update public.app_settings
  set operators_add_markers = p_on, updated_by = (select auth.uid()), updated_at = now()
  where id and operators_add_markers is distinct from p_on;
  if found then
    perform public.write_activity('marks.operators_add', 'settings', 'marks', null,
      case when p_on then 'Operators can add markers' else 'Operators cannot add markers' end, jsonb_build_object('on', p_on));
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. The marking functions of migration 094, now with halls
-- -----------------------------------------------------------------------------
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
  v_halls uuid[] := public.mark_halls_of((select auth.uid()));
begin
  perform public.mark_require_entry();
  perform public.mark_hold_exam(p_exam, false);
  if p_centre <> all (v_halls) then
    raise exception 'Choose one of your own halls.' using errcode = 'P0001';
  end if;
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

create or replace function public.mark_sheet_set(p_exam uuid, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
  v_halls uuid[] := public.mark_halls_of((select auth.uid()));
  v_centre uuid;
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
    if v_halls is not null then
      v_centre := null;
      select m.centre_id into v_centre from public.mark_sheets m
      where m.exam_id = p_exam and m.student_id = r.id for update;
      if v_centre <> all (v_halls) then
        raise exception 'This student is in %, which is not one of your halls.', (select c.name from public.centres c where c.id = v_centre)
          using errcode = 'P0001';
      end if;
      -- Only a student who has no hall yet can be left without one.
      if r.v ? 'centre_id' and coalesce((r.v ->> 'centre_id')::uuid, v_centre) is not null
         and coalesce(((r.v ->> 'centre_id')::uuid) <> all (v_halls), true) then
        raise exception 'Choose one of your own halls.' using errcode = 'P0001';
      end if;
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
  v_hall uuid;
  -- null for an Operator, who marks every hall.
  v_halls uuid[] := public.mark_halls_of(me);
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

    v_centre := null;
    select c.id into v_centre from public.centres c where c.id = r.centre_id;
    -- Held, so the hall cannot change between this look and the save.
    v_hall := null;
    select m.centre_id into v_hall from public.mark_sheets m
    where m.exam_id = p_exam and m.student_id = r.student_id for update;
    v_hall := coalesce(v_hall, v_centre);
    if v_hall <> all (v_halls) then
      reason := 'This student is in ' || (select c.name from public.centres c where c.id = v_hall) || ', which is not one of your halls';
      return next;
      continue;
    end if;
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

create or replace function public.mark_assign(p_exam uuid, p_parts uuid[], p_students uuid[], p_user uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_hall text;
  n integer;
begin
  perform public.mark_require_operator();
  v_name := public.mark_hold_exam(p_exam, true);
  if p_user is not null and not public.mark_can_enter(p_user) then
    raise exception '% cannot enter marks. Give them a hall first.', coalesce(public.profile_name(p_user), 'This member')
      using errcode = 'P0001';
  end if;
  if p_user is not null then
    select c.name into v_hall
    from public.mark_sheets s join public.centres c on c.id = s.centre_id
    where s.exam_id = p_exam and s.student_id = any (p_students) and s.centre_id <> all (public.mark_halls_of(p_user))
    limit 1;
    if v_hall is not null then
      raise exception '% does not mark in %.', coalesce(public.profile_name(p_user), 'This member'), v_hall using errcode = 'P0001';
    end if;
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
    raise exception '% cannot enter marks. Give them a hall first.', v_bad using errcode = 'P0001';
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

revoke all on function
  public.mark_is_operator_user(uuid),
  public.mark_halls_of(uuid),
  public.mark_can_add_markers(),
  public.mark_marker_halls(),
  public.mark_halls_view(),
  public.mark_halls_set(uuid, uuid[]),
  public.mark_operators_add_set(boolean)
from public, anon, authenticated;
grant execute on function
  public.mark_marker_halls(),
  public.mark_halls_view(),
  public.mark_halls_set(uuid, uuid[]),
  public.mark_operators_add_set(boolean)
to authenticated;
