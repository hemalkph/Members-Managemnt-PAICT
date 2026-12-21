-- Class operations. Safe to run twice.
--   1. Sessions: dated class_sessions on an existing class, with a readiness checklist (session_checks).
--   2. Shifts: staff_shifts with no overlapping published duty per person, and a duty history (shift_events).
--   3. Leave: leave_requests with per-shift cover (leave_covers), approved by a planner.
--   4. Suggestions: assignee_load() gives each member's load, clashes and time away, never a leave reason.
-- Nothing here writes fees, tute stock, salary or payroll, and nothing reassigns tasks or paper stages.

create extension if not exists btree_gist with schema extensions;

-- The Staff roster can be given to a member who plans duties without opening Classes.
-- Same as 20270119000098 with 'roster' added to the member pages.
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
      when p_page = any (array['papers', 'tasks', 'classes', 'notices', 'student_results', 'students', 'fee_reminders', 'tutes', 'post', 'class_ops', 'al_results', 'student_details', 'marks', 'roster']) then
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

-- Who plans duties and decides leave: Classes or Staff roster editors.
create or replace function public.is_planner(p_edit boolean default true)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_page('class_ops', p_edit) or public.has_page('roster', p_edit);
$$;
revoke execute on function public.is_planner(boolean) from public, anon;
grant execute on function public.is_planner(boolean) to authenticated;

create or replace function public.colombo_day(p_at timestamptz)
returns date
language sql
immutable
set search_path = ''
as $$ select (p_at at time zone 'Asia/Colombo')::date; $$;

-- -----------------------------------------------------------------------------
-- 1. Sessions and readiness
-- -----------------------------------------------------------------------------
create table if not exists public.class_sessions (
  id             uuid primary key default gen_random_uuid(),
  class_id       uuid not null references public.fee_classes (id) on delete cascade,
  centre_id      uuid references public.centres (id) on delete set null,
  exam_id        uuid references public.exams (id) on delete set null,
  mode           text not null check (mode in ('physical', 'online')),
  starts_at      timestamptz not null,
  ends_at        timestamptz not null,
  topic          text not null default '' check (char_length(topic) <= 200),
  meeting_link   text check (meeting_link is null or (meeting_link ~ '^https://' and char_length(meeting_link) <= 500)),
  coordinator_id uuid references public.profiles (id) on delete set null,
  -- Lifecycle only. Readiness is worked out from the checks, never stored here.
  state          text not null default 'draft' check (state in ('draft', 'published', 'running', 'closed', 'cancelled')),
  start_reason   text not null default '' check (char_length(start_reason) <= 500),
  close_note     text not null default '' check (char_length(close_note) <= 1000),
  version        integer not null default 1,
  created_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (ends_at > starts_at and ends_at <= starts_at + interval '12 hours')
);
create index if not exists class_sessions_starts_idx on public.class_sessions (starts_at);
create index if not exists class_sessions_class_idx on public.class_sessions (class_id, starts_at);
create index if not exists class_sessions_centre_idx on public.class_sessions (centre_id, starts_at);
create index if not exists class_sessions_coordinator_idx on public.class_sessions (coordinator_id);

-- One row per kind of check. Owner, evidence and who confirmed it when.
create table if not exists public.session_checks (
  id         uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.class_sessions (id) on delete cascade,
  kind       text not null check (kind in ('hall', 'link', 'staff', 'paper', 'printing', 'tutes', 'lms')),
  owner_id   uuid references public.profiles (id) on delete set null,
  done       boolean not null default false,
  -- Not needed for this session. A skipped check does not count either way.
  skipped    boolean not null default false,
  evidence   text not null default '' check (char_length(evidence) <= 500),
  -- Explicit links: a monthly tute plan alone does not prove what this session gets.
  paper_id   uuid references public.papers (id) on delete set null,
  tute_ids   uuid[] not null default '{}' check (cardinality(tute_ids) <= 10),
  checked_by uuid references public.profiles (id) on delete set null,
  checked_at timestamptz,
  unique (session_id, kind)
);
create index if not exists session_checks_owner_idx on public.session_checks (owner_id);
create index if not exists session_checks_paper_idx on public.session_checks (paper_id);

-- -----------------------------------------------------------------------------
-- 2. Shifts and duties
-- -----------------------------------------------------------------------------
create table if not exists public.staff_shifts (
  id               uuid primary key default gen_random_uuid(),
  session_id       uuid references public.class_sessions (id) on delete cascade,
  kind             text not null check (kind in ('class', 'invigilation', 'marking', 'office', 'meeting')),
  role_id          uuid references public.roles (id) on delete set null,
  venue            text not null default '' check (char_length(venue) <= 120),
  starts_at        timestamptz not null,
  ends_at          timestamptz not null,
  state            text not null default 'draft' check (state in ('draft', 'published', 'cancelled')),
  assignee_id      uuid references public.profiles (id) on delete set null,
  -- The planner who owns an empty published shift, so a gap always has a name on it.
  vacancy_owner_id uuid references public.profiles (id) on delete set null,
  started_at       timestamptz,
  finished_at      timestamptz,
  handover         text not null default '' check (char_length(handover) <= 1000),
  version          integer not null default 1,
  created_by       uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  check (ends_at > starts_at and ends_at <= starts_at + interval '16 hours'),
  -- Half-open ranges: a shift ending at 12:00 and one starting at 12:00 do not clash.
  constraint staff_shifts_no_overlap exclude using gist (
    assignee_id with =, tstzrange(starts_at, ends_at, '[)') with &&
  ) where (state = 'published' and assignee_id is not null)
);
create index if not exists staff_shifts_session_idx on public.staff_shifts (session_id);
create index if not exists staff_shifts_assignee_idx on public.staff_shifts (assignee_id, starts_at);
create index if not exists staff_shifts_starts_idx on public.staff_shifts (starts_at);

create table if not exists public.shift_events (
  id         uuid primary key default gen_random_uuid(),
  shift_id   uuid not null references public.staff_shifts (id) on delete cascade,
  actor_id   uuid references public.profiles (id) on delete set null,
  event      text not null check (event in ('assigned', 'unassigned', 'published', 'cancelled', 'moved', 'started', 'checked', 'unchecked', 'issue', 'finished', 'covered')),
  item_id    uuid,
  person_id  uuid references public.profiles (id) on delete set null,
  note       text not null default '' check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists shift_events_shift_idx on public.shift_events (shift_id, created_at);

-- Is the caller on a published duty for this session?
create or replace function public.on_session_duty(p_session uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff_shifts s
    where s.session_id = p_session and s.assignee_id = (select auth.uid()) and s.state = 'published'
  );
$$;
revoke execute on function public.on_session_duty(uuid) from public, anon;
grant execute on function public.on_session_duty(uuid) to authenticated;

-- Read helpers that skip row security, so the two read policies below never call each other.
create or replace function public.coordinates_session(p_session uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.class_sessions s where s.id = p_session and s.coordinator_id = (select auth.uid()));
$$;
create or replace function public.owns_session_check(p_session uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.session_checks c where c.session_id = p_session and c.owner_id = (select auth.uid()));
$$;
revoke execute on function public.coordinates_session(uuid), public.owns_session_check(uuid) from public, anon;
grant execute on function public.coordinates_session(uuid), public.owns_session_check(uuid) to authenticated;

alter table public.class_sessions enable row level security;
alter table public.session_checks enable row level security;
alter table public.staff_shifts enable row level security;
alter table public.shift_events enable row level security;
revoke all on public.class_sessions, public.session_checks, public.staff_shifts, public.shift_events from anon;
revoke insert, update, delete, truncate on public.class_sessions, public.session_checks, public.staff_shifts, public.shift_events from authenticated;

drop policy if exists "class_sessions read" on public.class_sessions;
create policy "class_sessions read" on public.class_sessions for select to authenticated
  using (
    public.is_planner(false)
    or coordinator_id = (select auth.uid())
    or public.on_session_duty(id)
    or public.owns_session_check(id)
  );

drop policy if exists "session_checks read" on public.session_checks;
create policy "session_checks read" on public.session_checks for select to authenticated
  using (
    public.is_planner(false)
    or owner_id = (select auth.uid())
    or public.on_session_duty(session_id)
    or public.coordinates_session(session_id)
  );

-- A member sees only their own published or cancelled duties, never drafts.
drop policy if exists "staff_shifts read" on public.staff_shifts;
create policy "staff_shifts read" on public.staff_shifts for select to authenticated
  using (public.is_planner(false) or (assignee_id = (select auth.uid()) and state <> 'draft'));

drop policy if exists "shift_events read" on public.shift_events;
create policy "shift_events read" on public.shift_events for select to authenticated
  using (
    public.is_planner(false)
    or exists (select 1 from public.staff_shifts s where s.id = shift_id and s.assignee_id = (select auth.uid()) and s.state <> 'draft')
  );

-- The checks each kind of session starts with.
create or replace function public.session_check_kinds(p_mode text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case p_mode
    when 'online' then array['link', 'staff', 'paper', 'lms']
    else array['hall', 'staff', 'paper', 'printing', 'tutes']
  end;
$$;

-- Create or edit a session. Moving it moves its shifts by the same amount.
create or replace function public.save_class_session(
  p_id uuid, p_version integer, p_class uuid, p_mode text, p_starts timestamptz, p_ends timestamptz,
  p_centre uuid default null, p_exam uuid default null, p_topic text default '', p_link text default null,
  p_coordinator uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  cur public.class_sessions;
  new_id uuid;
  shift_delta interval;
  s record;
begin
  if not public.has_page('class_ops', true) then
    raise exception 'You can''t plan class sessions.' using errcode = '42501';
  end if;
  if p_mode not in ('physical', 'online') then
    raise exception 'Choose Physical or Online.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.fee_classes c where c.id = p_class) then
    raise exception 'That class no longer exists.' using errcode = '22023';
  end if;
  if p_coordinator is not null and not exists (select 1 from public.profiles p where p.id = p_coordinator and p.is_active) then
    raise exception 'The coordinator must be an active member.' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.class_sessions (class_id, centre_id, exam_id, mode, starts_at, ends_at, topic, meeting_link, coordinator_id, created_by)
    values (p_class, p_centre, p_exam, p_mode, p_starts, p_ends, left(trim(coalesce(p_topic, '')), 200),
            nullif(trim(coalesce(p_link, '')), ''), p_coordinator, me)
    returning id into new_id;
    insert into public.session_checks (session_id, kind)
    select new_id, k from unnest(public.session_check_kinds(p_mode)) k
    on conflict (session_id, kind) do nothing;
    return new_id;
  end if;

  select * into cur from public.class_sessions where id = p_id for update;
  if not found then
    raise exception 'That session no longer exists.' using errcode = '22023';
  end if;
  if cur.version <> p_version then
    raise exception 'Someone else changed this session. Reload to see their change.' using errcode = '40001';
  end if;
  if cur.state in ('closed', 'cancelled') then
    raise exception 'A closed or cancelled session can''t be edited.' using errcode = '22023';
  end if;

  update public.class_sessions
  set class_id = p_class, centre_id = p_centre, exam_id = p_exam, mode = p_mode, starts_at = p_starts, ends_at = p_ends,
      topic = left(trim(coalesce(p_topic, '')), 200), meeting_link = nullif(trim(coalesce(p_link, '')), ''),
      coordinator_id = p_coordinator, version = version + 1, updated_at = now()
  where id = p_id;

  -- A change of mode adds the new kinds and drops checks that no longer apply.
  if cur.mode <> p_mode then
    delete from public.session_checks where session_id = p_id and kind <> all (public.session_check_kinds(p_mode));
    insert into public.session_checks (session_id, kind)
    select p_id, k from unnest(public.session_check_kinds(p_mode)) k
    on conflict (session_id, kind) do nothing;
  end if;

  shift_delta := p_starts - cur.starts_at;
  if shift_delta <> interval '0' then
    for s in
      update public.staff_shifts
      set starts_at = starts_at + shift_delta, ends_at = ends_at + shift_delta, version = version + 1
      where session_id = p_id and state <> 'cancelled'
      returning id, assignee_id, state
    loop
      insert into public.shift_events (shift_id, actor_id, event, note)
      values (s.id, me, 'moved', 'Session moved');
      if s.state = 'published' and s.assignee_id is not null then
        perform public.notify(s.assignee_id, 'shift.moved', 'Your duty time changed',
          'Now ' || to_char(p_starts at time zone 'Asia/Colombo', 'FMDD Mon, HH24:MI'), '/dashboard/duty/' || s.id,
          'shift-moved:' || s.id || ':' || extract(epoch from now())::bigint);
      end if;
    end loop;
  end if;
  return p_id;
exception
  when exclusion_violation then
    raise exception 'Moving this session makes someone''s duties overlap. Change their shift first.' using errcode = '22023';
end;
$$;
revoke execute on function public.save_class_session(uuid, integer, uuid, text, timestamptz, timestamptz, uuid, uuid, text, text, uuid) from public, anon;
grant execute on function public.save_class_session(uuid, integer, uuid, text, timestamptz, timestamptz, uuid, uuid, text, text, uuid) to authenticated;

-- Lifecycle moves. Starting with checks still open needs a reason.
create or replace function public.set_session_state(p_id uuid, p_version integer, p_next text, p_note text default '')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  cur public.class_sessions;
  note text := left(trim(coalesce(p_note, '')), 1000);
  s record;
begin
  select * into cur from public.class_sessions where id = p_id for update;
  if not found then
    raise exception 'That session no longer exists.' using errcode = '22023';
  end if;
  if not (public.has_page('class_ops', true) or (cur.coordinator_id is not distinct from me and p_next in ('running', 'closed'))) then
    raise exception 'You can''t change this session.' using errcode = '42501';
  end if;
  if cur.version <> p_version then
    raise exception 'Someone else changed this session. Reload to see their change.' using errcode = '40001';
  end if;
  if not (
    (cur.state = 'draft' and p_next in ('published', 'cancelled'))
    or (cur.state = 'published' and p_next in ('draft', 'running', 'cancelled'))
    or (cur.state = 'running' and p_next = 'closed')
    or (cur.state = 'cancelled' and p_next = 'draft')
  ) then
    raise exception 'A % session can''t become %.', cur.state, p_next using errcode = '22023';
  end if;
  if p_next = 'running' and note = '' and exists (
    select 1 from public.session_checks c where c.session_id = p_id and not c.done and not c.skipped
  ) then
    raise exception 'Some checks are still open. Say why you are starting anyway.' using errcode = '22023';
  end if;

  update public.class_sessions
  set state = p_next, version = version + 1, updated_at = now(),
      start_reason = case when p_next = 'running' then note else start_reason end,
      close_note = case when p_next = 'closed' then note else close_note end
  where id = p_id;

  -- Cancelling the session cancels its duties, and tells whoever had one.
  if p_next = 'cancelled' then
    for s in
      select x.id, x.assignee_id, x.state from public.staff_shifts x
      where x.session_id = p_id and x.state <> 'cancelled'
      for update
    loop
      update public.staff_shifts set state = 'cancelled', version = version + 1 where id = s.id;
      insert into public.shift_events (shift_id, actor_id, event, note) values (s.id, me, 'cancelled', 'Session cancelled');
      if s.assignee_id is not null and s.state = 'published' then
        perform public.notify(s.assignee_id, 'shift.cancelled', 'A duty was cancelled',
          'The class session was cancelled.', '/week', 'shift-cancelled:' || s.id);
      end if;
    end loop;
  end if;
  return cur.version + 1;
end;
$$;
revoke execute on function public.set_session_state(uuid, integer, text, text) from public, anon;
grant execute on function public.set_session_state(uuid, integer, text, text) to authenticated;

-- Ticks and edits in one batch: [{id, done?, skipped?, evidence?, owner_id?, paper_id?, tute_ids?}].
-- Owners and people on duty can tick and add evidence. Classes editors can change everything.
create or replace function public.update_session_checks(p_session uuid, p_changes jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  editor boolean := public.has_page('class_ops', true);
  sess public.class_sessions;
  ch jsonb;
  cur public.session_checks;
  n integer := 0;
begin
  select * into sess from public.class_sessions where id = p_session;
  if not found then
    raise exception 'That session no longer exists.' using errcode = '22023';
  end if;
  if sess.state in ('closed', 'cancelled') then
    raise exception 'This session is % and its checks are locked.', sess.state using errcode = '22023';
  end if;
  if jsonb_typeof(p_changes) <> 'array' or jsonb_array_length(p_changes) > 20 then
    raise exception 'Send at most 20 changes.' using errcode = '22023';
  end if;

  for ch in select * from jsonb_array_elements(p_changes) loop
    select * into cur from public.session_checks where id = (ch ->> 'id')::uuid and session_id = p_session for update;
    if not found then
      raise exception 'That check is not on this session.' using errcode = '22023';
    end if;
    if not editor and not (
      cur.owner_id is not distinct from me or sess.coordinator_id is not distinct from me or public.on_session_duty(p_session)
    ) then
      raise exception 'You can''t tick this check.' using errcode = '42501';
    end if;
    if not editor and (ch ? 'owner_id' or ch ? 'paper_id' or ch ? 'tute_ids' or ch ? 'skipped') then
      raise exception 'Only Classes editors can change who owns a check or what it links to.' using errcode = '42501';
    end if;
    if ch ? 'owner_id' and ch ->> 'owner_id' is not null
       and not exists (select 1 from public.profiles p where p.id = (ch ->> 'owner_id')::uuid and p.is_active) then
      raise exception 'The owner must be an active member.' using errcode = '22023';
    end if;

    update public.session_checks
    set done       = coalesce((ch ->> 'done')::boolean, done),
        skipped    = coalesce((ch ->> 'skipped')::boolean, skipped),
        evidence   = case when ch ? 'evidence' then left(trim(coalesce(ch ->> 'evidence', '')), 500) else evidence end,
        owner_id   = case when ch ? 'owner_id' then (ch ->> 'owner_id')::uuid else owner_id end,
        paper_id   = case when ch ? 'paper_id' then (ch ->> 'paper_id')::uuid else paper_id end,
        tute_ids   = case when ch ? 'tute_ids'
                          then coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(ch -> 'tute_ids') x), '{}')
                          else tute_ids end,
        -- A new confirmation, or a new paper, restarts the clock the paper revision is compared with.
        checked_at = case when coalesce((ch ->> 'done')::boolean, false) or (ch ? 'paper_id') then now() else checked_at end,
        checked_by = case when coalesce((ch ->> 'done')::boolean, false) or (ch ? 'paper_id') then me else checked_by end
    where id = cur.id;
    n := n + 1;
  end loop;
  update public.class_sessions set updated_at = now() where id = p_session;
  return n;
end;
$$;
revoke execute on function public.update_session_checks(uuid, jsonb) from public, anon;
grant execute on function public.update_session_checks(uuid, jsonb) to authenticated;

-- Create or edit a shift. The overlap rule is the table's exclusion constraint.
create or replace function public.save_shift(
  p_id uuid, p_version integer, p_session uuid, p_kind text, p_starts timestamptz, p_ends timestamptz,
  p_assignee uuid default null, p_role uuid default null, p_venue text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  cur public.staff_shifts;
  new_id uuid;
begin
  if not public.is_planner() then
    raise exception 'You can''t plan duties.' using errcode = '42501';
  end if;
  if p_assignee is not null and not exists (select 1 from public.profiles p where p.id = p_assignee and p.is_active) then
    raise exception 'Choose an active member.' using errcode = '22023';
  end if;
  if p_assignee is not null and p_role is not null
     and not exists (select 1 from public.member_roles m where m.user_id = p_assignee and m.role_id = p_role) then
    raise exception '% does not have the % role.', coalesce(public.profile_name(p_assignee), 'That member'),
      (select r.name from public.roles r where r.id = p_role) using errcode = '22023';
  end if;
  if p_session is not null and not exists (
    select 1 from public.class_sessions s where s.id = p_session and s.state not in ('closed', 'cancelled')
  ) then
    raise exception 'That session is closed or cancelled.' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.staff_shifts (session_id, kind, role_id, venue, starts_at, ends_at, assignee_id, created_by)
    values (p_session, p_kind, p_role, left(trim(coalesce(p_venue, '')), 120), p_starts, p_ends, p_assignee, me)
    returning id into new_id;
    if p_assignee is not null then
      insert into public.shift_events (shift_id, actor_id, event, person_id) values (new_id, me, 'assigned', p_assignee);
    end if;
    return new_id;
  end if;

  select * into cur from public.staff_shifts where id = p_id for update;
  if not found then
    raise exception 'That duty no longer exists.' using errcode = '22023';
  end if;
  if cur.version <> p_version then
    raise exception 'Someone else changed this duty. Reload to see their change.' using errcode = '40001';
  end if;
  if cur.state = 'cancelled' or cur.finished_at is not null then
    raise exception 'A cancelled or finished duty can''t be changed.' using errcode = '22023';
  end if;

  update public.staff_shifts
  set session_id = p_session, kind = p_kind, role_id = p_role, venue = left(trim(coalesce(p_venue, '')), 120),
      starts_at = p_starts, ends_at = p_ends, assignee_id = p_assignee,
      vacancy_owner_id = case when p_assignee is null then coalesce(vacancy_owner_id, me) else null end,
      started_at = case when p_assignee is distinct from cur.assignee_id then null else started_at end,
      version = version + 1
  where id = p_id;

  if p_assignee is distinct from cur.assignee_id then
    if cur.assignee_id is not null then
      insert into public.shift_events (shift_id, actor_id, event, person_id) values (p_id, me, 'unassigned', cur.assignee_id);
      if cur.state = 'published' then
        perform public.notify(cur.assignee_id, 'shift.unassigned', 'A duty was given to someone else',
          to_char(cur.starts_at at time zone 'Asia/Colombo', 'FMDD Mon, HH24:MI'), '/week',
          'shift-off:' || p_id || ':' || (cur.version + 1));
      end if;
    end if;
    if p_assignee is not null then
      insert into public.shift_events (shift_id, actor_id, event, person_id) values (p_id, me, 'assigned', p_assignee);
      if cur.state = 'published' then
        perform public.notify(p_assignee, 'shift.assigned', 'New duty',
          to_char(p_starts at time zone 'Asia/Colombo', 'FMDD Mon, HH24:MI'), '/dashboard/duty/' || p_id,
          'shift-on:' || p_id || ':' || (cur.version + 1));
      end if;
    end if;
  elsif cur.state = 'published' and p_assignee is not null and (p_starts <> cur.starts_at or p_ends <> cur.ends_at) then
    insert into public.shift_events (shift_id, actor_id, event) values (p_id, me, 'moved');
    perform public.notify(p_assignee, 'shift.moved', 'Your duty time changed',
      'Now ' || to_char(p_starts at time zone 'Asia/Colombo', 'FMDD Mon, HH24:MI'), '/dashboard/duty/' || p_id,
      'shift-moved:' || p_id || ':' || (cur.version + 1));
  end if;
  return p_id;
exception
  when exclusion_violation then
    raise exception 'This overlaps another published duty for that person.' using errcode = '22023';
end;
$$;
revoke execute on function public.save_shift(uuid, integer, uuid, text, timestamptz, timestamptz, uuid, uuid, text) from public, anon;
grant execute on function public.save_shift(uuid, integer, uuid, text, timestamptz, timestamptz, uuid, uuid, text) to authenticated;

create or replace function public.set_shift_state(p_id uuid, p_version integer, p_next text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  cur public.staff_shifts;
begin
  if not public.is_planner() then
    raise exception 'You can''t plan duties.' using errcode = '42501';
  end if;
  select * into cur from public.staff_shifts where id = p_id for update;
  if not found then
    raise exception 'That duty no longer exists.' using errcode = '22023';
  end if;
  if cur.version <> p_version then
    raise exception 'Someone else changed this duty. Reload to see their change.' using errcode = '40001';
  end if;
  if not ((cur.state = 'draft' and p_next in ('published', 'cancelled')) or (cur.state = 'published' and p_next in ('draft', 'cancelled'))) then
    raise exception 'A % duty can''t become %.', cur.state, p_next using errcode = '22023';
  end if;
  if cur.started_at is not null and p_next <> 'published' then
    raise exception 'This duty has started.' using errcode = '22023';
  end if;

  update public.staff_shifts
  set state = p_next, version = version + 1,
      vacancy_owner_id = case when p_next = 'published' and assignee_id is null then coalesce(vacancy_owner_id, me) else vacancy_owner_id end
  where id = p_id;
  insert into public.shift_events (shift_id, actor_id, event)
  select p_id, me, case p_next when 'published' then 'published' when 'cancelled' then 'cancelled' else 'unassigned' end
  where p_next <> 'draft';

  if cur.assignee_id is not null and p_next = 'published' then
    perform public.notify(cur.assignee_id, 'shift.assigned', 'New duty',
      to_char(cur.starts_at at time zone 'Asia/Colombo', 'FMDD Mon, HH24:MI'), '/dashboard/duty/' || p_id,
      'shift-on:' || p_id || ':' || (cur.version + 1));
  elsif cur.assignee_id is not null and cur.state = 'published' then
    perform public.notify(cur.assignee_id, 'shift.cancelled', 'A duty was cancelled',
      to_char(cur.starts_at at time zone 'Asia/Colombo', 'FMDD Mon, HH24:MI'), '/week',
      'shift-cancelled:' || p_id || ':' || (cur.version + 1));
  end if;
  return cur.version + 1;
exception
  when exclusion_violation then
    raise exception 'This overlaps another published duty for that person.' using errcode = '22023';
end;
$$;
revoke execute on function public.set_shift_state(uuid, integer, text) from public, anon;
grant execute on function public.set_shift_state(uuid, integer, text) to authenticated;

-- The person on duty: start, tick a check, report an issue, finish with a handover.
-- Start and finish need the current version. Ticks are safe to resend.
create or replace function public.record_duty(
  p_shift uuid, p_version integer, p_event text, p_item uuid default null, p_note text default '', p_done boolean default true
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  cur public.staff_shifts;
  sess public.class_sessions;
  note text := left(trim(coalesce(p_note, '')), 1000);
  who uuid;
begin
  select * into cur from public.staff_shifts where id = p_shift for update;
  if not found or cur.assignee_id is distinct from me then
    raise exception 'This duty is not yours.' using errcode = '42501';
  end if;
  if cur.state <> 'published' then
    raise exception 'This duty is %.', cur.state using errcode = '22023';
  end if;
  if cur.session_id is not null then
    select * into sess from public.class_sessions where id = cur.session_id;
    if sess.state in ('cancelled', 'closed') then
      raise exception 'The session is %.', sess.state using errcode = '22023';
    end if;
  end if;
  if p_event in ('start', 'finish') and cur.version <> p_version then
    raise exception 'This duty changed. Reload to see the latest.' using errcode = '40001';
  end if;
  if cur.finished_at is not null then
    raise exception 'This duty is finished.' using errcode = '22023';
  end if;

  case p_event
  when 'start' then
    if cur.started_at is not null then
      raise exception 'This duty has already started.' using errcode = '22023';
    end if;
    update public.staff_shifts set started_at = now(), version = version + 1 where id = p_shift;
    insert into public.shift_events (shift_id, actor_id, event) values (p_shift, me, 'started');
    return cur.version + 1;
  when 'check' then
    if cur.started_at is null then
      raise exception 'Start the duty first.' using errcode = '22023';
    end if;
    update public.session_checks
    set done = p_done,
        evidence = case when note <> '' then left(note, 500) else evidence end,
        checked_at = case when p_done then now() else checked_at end,
        checked_by = case when p_done then me else checked_by end
    where id = p_item and session_id = cur.session_id and not skipped;
    if not found then
      raise exception 'That check is not on this duty.' using errcode = '22023';
    end if;
    insert into public.shift_events (shift_id, actor_id, event, item_id, note)
    values (p_shift, me, case when p_done then 'checked' else 'unchecked' end, p_item, note);
    return cur.version;
  when 'issue' then
    if note = '' then
      raise exception 'Say what the issue is.' using errcode = '22023';
    end if;
    insert into public.shift_events (shift_id, actor_id, event, item_id, note) values (p_shift, me, 'issue', p_item, note);
    who := coalesce(sess.coordinator_id, cur.created_by);
    if who is not null and who <> me then
      perform public.notify(who, 'shift.issue', coalesce(public.profile_name(me), 'Someone') || ' reported an issue',
        left(note, 140), '/admin/class-ops?tab=staff', 'shift-issue:' || p_shift || ':' || extract(epoch from now())::bigint);
    end if;
    return cur.version;
  when 'finish' then
    if cur.started_at is null then
      raise exception 'Start the duty first.' using errcode = '22023';
    end if;
    update public.staff_shifts set finished_at = now(), handover = note, version = version + 1 where id = p_shift;
    insert into public.shift_events (shift_id, actor_id, event, note) values (p_shift, me, 'finished', note);
    return cur.version + 1;
  else
    raise exception 'Unknown duty step.' using errcode = '22023';
  end case;
end;
$$;
revoke execute on function public.record_duty(uuid, integer, text, uuid, text, boolean) from public, anon;
grant execute on function public.record_duty(uuid, integer, text, uuid, text, boolean) to authenticated;

-- What the person on duty needs, and nothing from fees or student records.
create or replace function public.my_duty(p_shift uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  s public.staff_shifts;
  sess public.class_sessions;
begin
  select * into s from public.staff_shifts where id = p_shift;
  if not found or s.assignee_id is distinct from me or s.state = 'draft' then
    return null;
  end if;
  select * into sess from public.class_sessions where id = s.session_id;
  return jsonb_build_object(
    'id', s.id, 'version', s.version, 'kind', s.kind, 'state', s.state, 'venue', s.venue,
    'startsAt', s.starts_at, 'endsAt', s.ends_at, 'startedAt', s.started_at, 'finishedAt', s.finished_at,
    'handover', s.handover,
    'session', case when sess.id is null then null else jsonb_build_object(
      'id', sess.id, 'state', sess.state, 'mode', sess.mode, 'topic', sess.topic, 'link', sess.meeting_link,
      'className', (select c.name from public.fee_classes c where c.id = sess.class_id),
      'centre', (select c.name from public.centres c where c.id = sess.centre_id),
      'coordinator', public.profile_name(sess.coordinator_id)
    ) end,
    'checks', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'done', c.done, 'evidence', c.evidence,
                                          'mine', c.owner_id is not distinct from me) order by array_position(array['hall','link','staff','paper','printing','tutes','lms'], c.kind))
      from public.session_checks c where c.session_id = s.session_id and not c.skipped
    ), '[]'::jsonb),
    'issues', coalesce((
      select jsonb_agg(jsonb_build_object('at', e.created_at, 'note', e.note) order by e.created_at)
      from public.shift_events e where e.shift_id = s.id and e.event = 'issue'
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.my_duty(uuid) from public, anon;
grant execute on function public.my_duty(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Leave and cover
-- -----------------------------------------------------------------------------
create table if not exists public.leave_requests (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  day_from      date not null,
  day_to        date not null,
  -- Private: the member and planners only. Team availability shows "Approved leave".
  reason        text not null default '' check (char_length(reason) <= 500),
  state         text not null default 'pending' check (state in ('pending', 'approved', 'declined', 'withdrawn')),
  version       integer not null default 1,
  decided_by    uuid references public.profiles (id) on delete set null,
  decided_at    timestamptz,
  decision_note text not null default '' check (char_length(decision_note) <= 500),
  day_off_id    uuid references public.member_days_off (id) on delete set null,
  created_at    timestamptz not null default now(),
  check (day_to >= day_from and day_to <= day_from + 60)
);
create index if not exists leave_requests_user_idx on public.leave_requests (user_id, day_from);
create index if not exists leave_requests_state_idx on public.leave_requests (state);
create index if not exists leave_requests_day_off_idx on public.leave_requests (day_off_id);

create table if not exists public.leave_covers (
  request_id    uuid not null references public.leave_requests (id) on delete cascade,
  shift_id      uuid not null references public.staff_shifts (id) on delete cascade,
  proposed_id   uuid references public.profiles (id) on delete set null,
  -- The duty as it was when cover was asked. A later change makes the answer stale.
  shift_version integer not null,
  response      text not null default 'pending' check (response in ('pending', 'accepted', 'declined')),
  responded_at  timestamptz,
  primary key (request_id, shift_id)
);
create index if not exists leave_covers_shift_idx on public.leave_covers (shift_id);
create index if not exists leave_covers_proposed_idx on public.leave_covers (proposed_id);

alter table public.leave_requests enable row level security;
alter table public.leave_covers enable row level security;
revoke all on public.leave_requests, public.leave_covers from anon;
revoke insert, update, delete, truncate on public.leave_requests, public.leave_covers from authenticated;

drop policy if exists "leave_requests read" on public.leave_requests;
create policy "leave_requests read" on public.leave_requests for select to authenticated
  using (user_id = (select auth.uid()) or public.is_planner(false));

-- The proposed cover sees the row asking them, not the reason (that stays on leave_requests).
drop policy if exists "leave_covers read" on public.leave_covers;
create policy "leave_covers read" on public.leave_covers for select to authenticated
  using (
    proposed_id = (select auth.uid())
    or public.is_planner(false)
    or exists (select 1 from public.leave_requests r where r.id = request_id and r.user_id = (select auth.uid()))
  );

-- Approved leave can only be changed by a planner, not removed as an ordinary day off.
create or replace function public.day_off_delete(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_user uuid;
  row_from date;
  row_to date;
begin
  select d.user_id, d.day_from, d.day_to into row_user, row_from, row_to from public.member_days_off d where d.id = p_id;
  if row_user is null then
    raise exception 'Day off not found.' using errcode = 'P0001';
  end if;
  if row_user <> (select auth.uid()) and not public.is_admin() then
    raise exception 'You can only remove your own days off.' using errcode = '42501';
  end if;
  if exists (select 1 from public.leave_requests r where r.day_off_id = p_id and r.state = 'approved') then
    raise exception 'This is approved leave. Ask a planner to change it.' using errcode = '22023';
  end if;
  delete from public.member_days_off where id = p_id;
  perform public.write_activity('member.day_off_removed', 'profile', row_user::text, row_user,
    'Removed days off ' || to_char(row_from, 'FMDD Mon')
      || case when row_to > row_from then ' – ' || to_char(row_to, 'FMDD Mon') else '' end,
    jsonb_build_object('from', row_from, 'to', row_to));
end;
$$;

-- Ask for leave. Covers: [{shift_id, proposed_id}] for the caller's own published duties in those days.
create or replace function public.request_leave(p_from date, p_to date, p_reason text, p_covers jsonb default '[]')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  new_id uuid;
  c jsonb;
  sh public.staff_shifts;
  who uuid;
begin
  if me is null or not exists (select 1 from public.profiles p where p.id = me and p.is_active) then
    raise exception 'You are not signed in.' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to > p_from + 60 then
    raise exception 'Choose up to 60 days.' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_covers, '[]')) <> 'array' or jsonb_array_length(coalesce(p_covers, '[]')) > 30 then
    raise exception 'Too many duties.' using errcode = '22023';
  end if;

  insert into public.leave_requests (user_id, day_from, day_to, reason)
  values (me, p_from, p_to, left(trim(coalesce(p_reason, '')), 500))
  returning id into new_id;

  for c in select * from jsonb_array_elements(coalesce(p_covers, '[]')) loop
    select * into sh from public.staff_shifts where id = (c ->> 'shift_id')::uuid;
    if not found or sh.assignee_id is distinct from me or sh.state <> 'published'
       or public.colombo_day(sh.starts_at) not between p_from and p_to then
      raise exception 'Only your own published duties on those days can be covered.' using errcode = '22023';
    end if;
    who := nullif(c ->> 'proposed_id', '')::uuid;
    if who = me then
      raise exception 'Choose someone else to cover.' using errcode = '22023';
    end if;
    if who is not null and not exists (select 1 from public.profiles p where p.id = who and p.is_active) then
      raise exception 'Choose an active member to cover.' using errcode = '22023';
    end if;
    insert into public.leave_covers (request_id, shift_id, proposed_id, shift_version)
    values (new_id, sh.id, who, sh.version);
    if who is not null then
      perform public.notify(who, 'leave.cover', 'Can you cover a duty?',
        coalesce(public.profile_name(me), 'A member') || ' asks you to cover ' || to_char(sh.starts_at at time zone 'Asia/Colombo', 'FMDD Mon, HH24:MI'),
        '/dashboard', 'leave-cover:' || new_id || ':' || sh.id);
    end if;
  end loop;
  return new_id;
end;
$$;
revoke execute on function public.request_leave(date, date, text, jsonb) from public, anon;
grant execute on function public.request_leave(date, date, text, jsonb) to authenticated;

-- The proposed cover answers. A duty changed since the ask makes the answer stale.
create or replace function public.respond_cover(p_request uuid, p_shift uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  cv public.leave_covers;
  req public.leave_requests;
begin
  select * into cv from public.leave_covers where request_id = p_request and shift_id = p_shift for update;
  if not found or cv.proposed_id is distinct from me then
    raise exception 'This cover request is not for you.' using errcode = '42501';
  end if;
  select * into req from public.leave_requests where id = p_request;
  if req.state <> 'pending' then
    raise exception 'This leave request is already %.', req.state using errcode = '22023';
  end if;
  if (select s.version from public.staff_shifts s where s.id = p_shift) <> cv.shift_version then
    raise exception 'This duty changed after they asked. They need to ask again.' using errcode = '40001';
  end if;
  update public.leave_covers
  set response = case when p_accept then 'accepted' else 'declined' end, responded_at = now()
  where request_id = p_request and shift_id = p_shift;
  perform public.notify(req.user_id, 'leave.cover_answer',
    coalesce(public.profile_name(me), 'Your cover') || case when p_accept then ' can cover' else ' can''t cover' end,
    'Your leave from ' || to_char(req.day_from, 'FMDD Mon'), '/week',
    'leave-answer:' || p_request || ':' || p_shift || ':' || p_accept::text);
end;
$$;
revoke execute on function public.respond_cover(uuid, uuid, boolean) from public, anon;
grant execute on function public.respond_cover(uuid, uuid, boolean) to authenticated;

create or replace function public.withdraw_leave(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.leave_requests set state = 'withdrawn', version = version + 1
  where id = p_id and user_id = (select auth.uid()) and state = 'pending';
  if not found then
    raise exception 'Only your own pending request can be withdrawn.' using errcode = '22023';
  end if;
end;
$$;
revoke execute on function public.withdraw_leave(uuid) from public, anon;
grant execute on function public.withdraw_leave(uuid) to authenticated;

-- A planner decides. On approval, accepted cover is rechecked under lock (answer still current, cover active,
-- right role, no clash). Anything not covered becomes a published gap owned by the deciding planner.
-- Tasks and paper stages are never moved here.
create or replace function public.decide_leave(p_id uuid, p_version integer, p_approve boolean, p_note text default '')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  req public.leave_requests;
  sh public.staff_shifts;
  cv public.leave_covers;
  covered integer := 0;
  gaps integer := 0;
  ok boolean;
  off_id uuid;
begin
  if not public.is_planner() then
    raise exception 'You can''t decide leave.' using errcode = '42501';
  end if;
  select * into req from public.leave_requests where id = p_id for update;
  if not found then
    raise exception 'That request no longer exists.' using errcode = '22023';
  end if;
  if req.user_id = me then
    raise exception 'Someone else has to decide your own leave.' using errcode = '42501';
  end if;
  if req.version <> p_version then
    raise exception 'Someone else already acted on this request. Reload to see it.' using errcode = '40001';
  end if;
  if req.state <> 'pending' then
    raise exception 'This request is already %.', req.state using errcode = '22023';
  end if;

  if not p_approve then
    update public.leave_requests
    set state = 'declined', version = version + 1, decided_by = me, decided_at = now(),
        decision_note = left(trim(coalesce(p_note, '')), 500)
    where id = p_id;
    perform public.notify(req.user_id, 'leave.declined', 'Leave not approved',
      coalesce(nullif(left(trim(coalesce(p_note, '')), 140), ''), to_char(req.day_from, 'FMDD Mon')), '/week',
      'leave-decided:' || p_id);
    return jsonb_build_object('state', 'declined', 'covered', 0, 'gaps', 0);
  end if;

  for sh in
    select * from public.staff_shifts s
    where s.assignee_id = req.user_id and s.state = 'published' and s.finished_at is null
      and public.colombo_day(s.starts_at) between req.day_from and req.day_to
    order by s.starts_at
    for update
  loop
    select * into cv from public.leave_covers where request_id = p_id and shift_id = sh.id;
    ok := found and cv.response = 'accepted' and cv.shift_version = sh.version
          and exists (select 1 from public.profiles p where p.id = cv.proposed_id and p.is_active)
          and (sh.role_id is null or exists (select 1 from public.member_roles m where m.user_id = cv.proposed_id and m.role_id = sh.role_id));
    if ok then
      begin
        update public.staff_shifts
        set assignee_id = cv.proposed_id, started_at = null, vacancy_owner_id = null, version = version + 1
        where id = sh.id;
      exception when exclusion_violation then
        ok := false;
      end;
    end if;
    if ok then
      covered := covered + 1;
      insert into public.shift_events (shift_id, actor_id, event, person_id, note)
      values (sh.id, me, 'covered', cv.proposed_id, 'Covering for ' || coalesce(public.profile_name(req.user_id), 'a member'));
      perform public.notify(cv.proposed_id, 'shift.assigned', 'You are covering a duty',
        to_char(sh.starts_at at time zone 'Asia/Colombo', 'FMDD Mon, HH24:MI'), '/dashboard/duty/' || sh.id,
        'shift-on:' || sh.id || ':' || (sh.version + 1));
    else
      gaps := gaps + 1;
      update public.staff_shifts
      set assignee_id = null, started_at = null, vacancy_owner_id = me, version = version + 1
      where id = sh.id;
      insert into public.shift_events (shift_id, actor_id, event, person_id, note)
      values (sh.id, me, 'unassigned', req.user_id, 'On approved leave');
    end if;
  end loop;

  -- Availability is recorded once, with no reason in it.
  if req.day_off_id is null then
    insert into public.member_days_off (user_id, day_from, day_to, note, created_by)
    values (req.user_id, req.day_from, req.day_to, 'Approved leave', me)
    returning id into off_id;
  else
    off_id := req.day_off_id;
  end if;

  update public.leave_requests
  set state = 'approved', version = version + 1, decided_by = me, decided_at = now(),
      decision_note = left(trim(coalesce(p_note, '')), 500), day_off_id = off_id
  where id = p_id;
  perform public.notify(req.user_id, 'leave.approved', 'Leave approved',
    to_char(req.day_from, 'FMDD Mon') || case when req.day_to > req.day_from then ' – ' || to_char(req.day_to, 'FMDD Mon') else '' end,
    '/week', 'leave-decided:' || p_id);
  return jsonb_build_object('state', 'approved', 'covered', covered, 'gaps', gaps);
end;
$$;
revoke execute on function public.decide_leave(uuid, integer, boolean, text) from public, anon;
grant execute on function public.decide_leave(uuid, integer, boolean, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Suggestions
-- -----------------------------------------------------------------------------
-- Each active member's load for a window: due work, duty clashes, time away (yes or no, never why),
-- and finished samples of a comparable paper stage. Only people who assign work can call it.
create or replace function public.assignee_load(
  p_from timestamptz, p_to timestamptz, p_role uuid default null, p_stage text default null
)
returns table (
  user_id uuid, name text, has_role boolean, due_work integer, clash boolean, away boolean,
  samples integer, median_hours numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not (public.has_page('tasks', true) or public.has_page('papers', true) or public.is_planner()) then
    raise exception 'You can''t see the team''s load.' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to > p_from + interval '62 days' then
    raise exception 'Choose a window of up to two months.' using errcode = '22023';
  end if;
  return query
  select p.id, p.full_name,
    p_role is null or exists (select 1 from public.member_roles m where m.user_id = p.id and m.role_id = p_role),
    ((select count(*) from public.tasks t
      where t.assignee_id = p.id and t.status in ('open', 'waiting')
        and t.due_date between public.colombo_day(p_from) and public.colombo_day(p_to) + 7)
     + (select count(*) from public.staff_shifts s
        where s.assignee_id = p.id and s.state = 'published' and s.starts_at < p_to + interval '7 days' and s.ends_at > p_from))::integer,
    exists (select 1 from public.staff_shifts s
            where s.assignee_id = p.id and s.state = 'published' and s.starts_at < p_to and s.ends_at > p_from),
    exists (select 1 from public.member_days_off d
            where d.user_id = p.id and d.day_from <= public.colombo_day(p_to) and d.day_to >= public.colombo_day(p_from))
      or exists (select 1 from public.leave_requests r
                 where r.user_id = p.id and r.state = 'approved'
                   and r.day_from <= public.colombo_day(p_to) and r.day_to >= public.colombo_day(p_from)),
    coalesce(st.n, 0)::integer, st.med
  from public.profiles p
  left join lateral (
    select count(*) as n,
           round((percentile_cont(0.5) within group (order by extract(epoch from (x.completed_at - x.started_at)) / 3600))::numeric, 1) as med
    from public.paper_stages x
    where p_stage is not null and x.owner_id = p.id and x.stage::text = p_stage and x.status = 'done'
      and x.started_at is not null and x.completed_at > x.started_at and x.completed_at > now() - interval '180 days'
  ) st on true
  where p.is_active
  order by p.id;
end;
$$;
revoke execute on function public.assignee_load(timestamptz, timestamptz, uuid, text) from public, anon;
grant execute on function public.assignee_load(timestamptz, timestamptz, uuid, text) to authenticated;

-- Cover I've been asked for and haven't answered: the duty and who asks, never their reason.
create or replace function public.my_cover_asks()
returns table (request_id uuid, shift_id uuid, starts_at timestamptz, ends_at timestamptz, kind text, venue text, asked_by text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.request_id, c.shift_id, s.starts_at, s.ends_at, s.kind, s.venue, public.profile_name(r.user_id)
  from public.leave_covers c
  join public.leave_requests r on r.id = c.request_id and r.state = 'pending'
  join public.staff_shifts s on s.id = c.shift_id
  where c.proposed_id = (select auth.uid()) and c.response = 'pending'
  order by s.starts_at;
$$;
revoke execute on function public.my_cover_asks() from public, anon;
grant execute on function public.my_cover_asks() to authenticated;

-- Names of active members, for choosing an owner, a person on duty or cover. Names only:
-- no contact details, roles or pay. Any active member may ask, since cover is chosen by members.
create or replace function public.active_member_names()
returns table (id uuid, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, coalesce(nullif(trim(p.full_name), ''), 'Member')
  from public.profiles p
  where p.is_active
    and exists (select 1 from public.profiles me where me.id = (select auth.uid()) and me.is_active)
  order by 2;
$$;
revoke execute on function public.active_member_names() from public, anon;
grant execute on function public.active_member_names() to authenticated;
