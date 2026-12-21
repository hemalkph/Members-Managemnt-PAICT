-- =============================================================================
-- A/L Results helpers (safe to run more than once)
--
-- Admins who can edit A/L Results add helpers to one batch from the page itself.
-- A helper is an active member (never an admin) with no A/L Results page access.
-- Page access stays on the Members page; this list sits beside it.
--
-- Helpers never get has_page('al_results'). They:
--   * read only the students claimed by or assigned to them (one extra policy),
--   * claim the next student in their batch (al_student_claim_next),
--   * save results only through al_helper_save_result,
-- and nothing else. Their two-step rule is the same as members on A/L Results:
-- the code is needed only by people who turned two-step on.
--
-- Nothing here drops or changes the signature of a function main's code calls.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. The helper list
-- -----------------------------------------------------------------------------
create table if not exists public.al_helpers (
  campaign_id uuid not null references public.al_campaigns (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  added_by    uuid references public.profiles (id) on delete set null,
  added_at    timestamptz not null default now(),
  primary key (campaign_id, user_id)
);

create index if not exists al_helpers_user_idx on public.al_helpers (user_id);

alter table public.al_helpers enable row level security;
-- Read and changed only through the functions below.
revoke all on table public.al_helpers from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Who is a helper
-- -----------------------------------------------------------------------------
-- Internal: is this person an active non-admin helper of this batch?
create or replace function public.al_user_is_helper(p_campaign uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.al_helpers h
    join public.profiles p on p.id = h.user_id
    where h.campaign_id = p_campaign
      and h.user_id = p_user
      and p.is_active
      and not p.is_admin
  );
$$;

revoke execute on function public.al_user_is_helper(uuid, uuid) from public, anon, authenticated;

-- The signed-in person, with the same two-step rule as members on A/L Results:
-- someone who turned two-step on needs the code (aal2).
create or replace function public.al_is_helper(p_campaign uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.al_user_is_helper(p_campaign, (select auth.uid()))
    and (
      coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2'
      or not exists (
        select 1
        from auth.mfa_factors f
        where f.user_id = (select auth.uid())
          and f.factor_type::text = 'totp'
          and f.status::text = 'verified'
      )
    );
$$;

revoke execute on function public.al_is_helper(uuid) from public, anon;
grant execute on function public.al_is_helper(uuid) to authenticated;

-- Internal: can students of this batch be handed to this person?
create or replace function public.al_can_work(p_user uuid, p_campaign uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.al_can_check(p_user) or public.al_user_is_helper(p_campaign, p_user);
$$;

revoke execute on function public.al_can_work(uuid, uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. A helper reads only their own students
-- -----------------------------------------------------------------------------
drop policy if exists "al_students: helper reads own" on public.al_students;
create policy "al_students: helper reads own" on public.al_students
  for select to authenticated
  using (assigned_to = (select auth.uid()) and (select public.al_is_helper(campaign_id)));

-- -----------------------------------------------------------------------------
-- 4. Lists
-- -----------------------------------------------------------------------------
-- The caller's helper batches, newest first (title and year only).
create or replace function public.al_my_helper_campaigns()
returns table (id uuid, title text, exam_year integer)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.title, c.exam_year
  from public.al_helpers h
  join public.al_campaigns c on c.id = h.campaign_id
  where h.user_id = (select auth.uid())
    and public.al_is_helper(c.id)
  order by c.exam_year desc, c.created_at desc;
$$;

revoke execute on function public.al_my_helper_campaigns() from public, anon;
grant execute on function public.al_my_helper_campaigns() to authenticated;

-- Everyone who can be handed students of this batch: A/L editors and its helpers.
create or replace function public.al_campaign_team(p_campaign uuid)
returns table (id uuid, full_name text, is_admin boolean, is_helper boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_page('al_results') then
    raise exception 'You are not allowed to see the A/L Results team.' using errcode = '42501';
  end if;
  return query
    select p.id, p.full_name, p.is_admin, public.al_user_is_helper(p_campaign, p.id)
    from public.profiles p
    where public.al_can_check(p.id) or public.al_user_is_helper(p_campaign, p.id)
    order by p.full_name asc;
end;
$$;

revoke execute on function public.al_campaign_team(uuid) from public, anon;
grant execute on function public.al_campaign_team(uuid) to authenticated;

-- Members who can be added: active, not admins, no A/L Results page access, not already in.
create or replace function public.al_helper_candidates(p_campaign uuid)
returns table (id uuid, full_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_page('al_results', true) then
    raise exception 'You are not allowed to add helpers.' using errcode = '42501';
  end if;
  return query
    select p.id, p.full_name
    from public.profiles p
    where p.is_active
      and not p.is_admin
      and coalesce(p.page_access ->> 'al_results', 'none') = 'none'
      and not exists (
        select 1 from public.al_helpers h where h.campaign_id = p_campaign and h.user_id = p.id
      )
    order by p.full_name asc;
end;
$$;

revoke execute on function public.al_helper_candidates(uuid) from public, anon;
grant execute on function public.al_helper_candidates(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Add and remove (A/L editors only; both go to the activity log)
-- -----------------------------------------------------------------------------
create or replace function public.al_helper_add(p_campaign uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  batch_title text;
  added integer;
begin
  if not public.has_page('al_results', true) then
    raise exception 'You are not allowed to add helpers.' using errcode = '42501';
  end if;

  select c.title into batch_title from public.al_campaigns c where c.id = p_campaign;
  if batch_title is null then
    raise exception 'This batch was not found.' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.profiles p
    where p.id = p_user
      and p.is_active
      and not p.is_admin
      and coalesce(p.page_access ->> 'al_results', 'none') = 'none'
  ) then
    raise exception 'Only active members without A/L Results access can be helpers.' using errcode = '22023';
  end if;

  insert into public.al_helpers (campaign_id, user_id, added_by)
  values (p_campaign, p_user, actor)
  on conflict (campaign_id, user_id) do nothing;
  get diagnostics added = row_count;

  if added > 0 then
    perform public.write_activity('al_helper.added', 'al_campaign', p_campaign::text, p_user,
      left('Added ' || coalesce(public.profile_name(p_user), 'a member') || ' as a helper on ' || batch_title, 500),
      jsonb_build_object('campaign_id', p_campaign));
  end if;
end;
$$;

revoke execute on function public.al_helper_add(uuid, uuid) from public, anon;
grant execute on function public.al_helper_add(uuid, uuid) to authenticated;

-- Their unfinished students go back to the queue. Returns how many.
create or replace function public.al_helper_remove(p_campaign uuid, p_user uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed integer;
  returned integer := 0;
begin
  if not public.has_page('al_results', true) then
    raise exception 'You are not allowed to remove helpers.' using errcode = '42501';
  end if;

  delete from public.al_helpers h where h.campaign_id = p_campaign and h.user_id = p_user;
  get diagnostics removed = row_count;
  if removed = 0 then
    return 0;
  end if;

  update public.al_students s
  set assigned_to = null,
      assigned_at = null,
      check_status = 'pending',
      updated_at = now()
  where s.campaign_id = p_campaign
    and s.assigned_to = p_user
    and s.check_status in ('pending', 'in_progress');
  get diagnostics returned = row_count;

  perform public.write_activity('al_helper.removed', 'al_campaign', p_campaign::text, p_user,
    left('Removed ' || coalesce(public.profile_name(p_user), 'a member') || ' as an A/L Results helper', 500),
    jsonb_build_object('campaign_id', p_campaign, 'students_returned', returned));

  return returned;
end;
$$;

revoke execute on function public.al_helper_remove(uuid, uuid) from public, anon;
grant execute on function public.al_helper_remove(uuid, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Claiming: helpers claim in their own batch (same signature, same order)
-- -----------------------------------------------------------------------------
create or replace function public.al_student_claim_next(p_campaign_id uuid, p_preset text default 'quality')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  picked uuid;
begin
  if not (public.has_page('al_results', true) or public.al_is_helper(p_campaign_id)) then
    raise exception 'You are not allowed to claim students.' using errcode = '42501';
  end if;

  -- First a student this member claimed and didn't finish, then one already
  -- assigned to them, then an unassigned one.
  select s.id
  into picked
  from public.al_students s
  where s.campaign_id = p_campaign_id
    and (
      (s.check_status = 'in_progress' and s.assigned_to = actor)
      or (
        s.check_status = 'pending'
        and (s.assigned_to = actor or s.assigned_to is null)
        and (
          p_preset = 'all'
          or (p_preset = 'enrolled' and s.enrollments > 0)
          or (p_preset = 'strict' and s.enrollments > 0 and s.live_sessions > 0)
          or (p_preset = 'quality' and s.enrollments > 0 and (s.live_sessions + s.recordings_watched + s.study_hours) > 0)
        )
      )
    )
  order by
    (s.check_status = 'in_progress') desc,
    -- coalesce: "assigned_to = actor" is null for unassigned rows, and desc sorts nulls first.
    coalesce(s.assigned_to = actor, false) desc,
    (s.nic_status = 'valid') desc,
    s.enrollments desc,
    s.live_sessions desc,
    s.recordings_watched desc,
    s.full_name asc
  limit 1
  for update skip locked;

  if picked is null then
    return null;
  end if;

  update public.al_students
  set assigned_to = actor,
      assigned_at = coalesce(assigned_at, now()),
      check_status = 'in_progress',
      updated_at = now()
  where id = picked;

  return picked;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Assigning: admins can hand students of a batch to its helpers too
-- -----------------------------------------------------------------------------
create or replace function public.al_students_assign(p_campaign_id uuid, p_student_ids uuid[], p_assignee uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_count integer;
begin
  if not public.has_page('al_results', true) then
    raise exception 'You are not allowed to assign students.' using errcode = '42501';
  end if;
  if p_assignee is not null and not public.al_can_work(p_assignee, p_campaign_id) then
    raise exception 'That member cannot check A/L results. Give them edit access to A/L Results or add them as a helper first.' using errcode = 'P0001';
  end if;

  update public.al_students
  set assigned_to = p_assignee,
      assigned_at = case when p_assignee is null then null else now() end,
      updated_at  = now()
  where campaign_id = p_campaign_id
    and id = any (coalesce(p_student_ids, '{}'));

  get diagnostics updated_count = row_count;
  return updated_count;
end;
$$;

create or replace function public.al_students_auto_distribute(
  p_campaign_id uuid,
  p_member_ids uuid[],
  p_preset text default 'quality',
  p_only_unassigned boolean default true,
  p_only_valid_nic boolean default false
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  members uuid[];
  m_count integer;
  assigned_total integer;
begin
  if not public.has_page('al_results', true) then
    raise exception 'You are not allowed to distribute students.' using errcode = '42501';
  end if;

  select array_agg(distinct p.id order by p.id)
  into members
  from public.profiles p
  where p.id = any (coalesce(p_member_ids, '{}'))
    and public.al_can_work(p.id, p_campaign_id);

  m_count := coalesce(array_length(members, 1), 0);
  if m_count = 0 then
    raise exception 'Select at least one member who can edit A/L Results or a helper.' using errcode = 'P0001';
  end if;

  with eligible as (
    select
      s.id,
      row_number() over (
        order by
          (s.nic_status = 'valid') desc,
          s.enrollments desc,
          s.live_sessions desc,
          s.recordings_watched desc,
          s.full_name asc
      ) as rn
    from public.al_students s
    where s.campaign_id = p_campaign_id
      and s.check_status = 'pending'
      and (not p_only_unassigned or s.assigned_to is null)
      and (not p_only_valid_nic or s.nic_status = 'valid')
      and (
        p_preset = 'all'
        or (p_preset = 'enrolled' and s.enrollments > 0)
        or (p_preset = 'strict' and s.enrollments > 0 and s.live_sessions > 0)
        or (p_preset = 'quality' and s.enrollments > 0 and (s.live_sessions + s.recordings_watched + s.study_hours) > 0)
      )
  )
  update public.al_students s
  set assigned_to = members[((e.rn - 1) % m_count) + 1],
      assigned_at = now(),
      updated_at  = now()
  from eligible e
  where s.id = e.id;

  get diagnostics assigned_total = row_count;
  if assigned_total > 0 then
    perform public.write_activity('al_results.distribute', 'al_results', p_campaign_id::text, null,
      'Shared ' || assigned_total || ' A/L students between ' || m_count || ' members',
      jsonb_build_object('preset', p_preset, 'members', m_count));
  end if;
  return assigned_total;
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. Saving: a helper saves a result on their own student, nothing else
-- -----------------------------------------------------------------------------
-- The same rules as the page's save for admins: a result needs the student's
-- consent, a result marks who checked it, a call marks the contact time.
create or replace function public.al_helper_save_result(p_student_id uuid, p_result jsonb)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  allowed constant text[] := array[
    'check_status', 'followup_notes', 'result_source', 'exam_index_number', 'doe_name', 'stream',
    'ict_grade', 'subjects', 'general_english_grade', 'common_general_test', 'z_score',
    'district_rank', 'island_rank', 'result_summary', 'raw_result_paste', 'consent'
  ];
  bad_key text;
  st record;
  v_status text;
  v_subjects jsonb;
  v_ict text;
  v_z numeric;
  v_summary text;
  v_consent_at timestamptz;
  has_result boolean;
  saved_at timestamptz := now();
begin
  if p_result is null or jsonb_typeof(p_result) <> 'object' then
    raise exception 'Send the result as an object.' using errcode = '22023';
  end if;
  select k into bad_key from jsonb_object_keys(p_result) k where k <> all (allowed) limit 1;
  if bad_key is not null then
    raise exception 'Only A/L Results admins can change %.', bad_key using errcode = '22023';
  end if;

  select s.campaign_id, s.assigned_to, s.consent_at
  into st
  from public.al_students s
  where s.id = p_student_id
  for update;

  if not found or st.assigned_to is distinct from actor or not public.al_is_helper(st.campaign_id) then
    raise exception 'You can only save results for students you claimed.' using errcode = '42501';
  end if;

  v_status := coalesce(nullif(p_result ->> 'check_status', ''), 'in_progress');
  if v_status not in ('in_progress', 'found', 'not_found', 'need_index', 'called', 'no_answer', 'wrong_number', 'skipped') then
    raise exception 'That status is not allowed here.' using errcode = '22023';
  end if;

  v_subjects := coalesce(p_result -> 'subjects', '[]'::jsonb);
  if jsonb_typeof(v_subjects) <> 'array' or jsonb_array_length(v_subjects) > 8 then
    raise exception 'Subjects must be a list of at most 8.' using errcode = '22023';
  end if;

  v_ict := coalesce(p_result ->> 'ict_grade', '');
  v_z := nullif(p_result ->> 'z_score', '')::numeric;
  v_summary := coalesce(p_result ->> 'result_summary', '');
  has_result := v_status = 'found' or v_ict <> '' or jsonb_array_length(v_subjects) > 0 or v_z is not null or v_summary <> '';

  v_consent_at := coalesce(st.consent_at, case when coalesce((p_result ->> 'consent')::boolean, false) then saved_at end);
  if has_result and v_consent_at is null then
    raise exception 'Tick that the student agreed to share this result before saving it.' using errcode = '22023';
  end if;

  update public.al_students s
  set check_status          = v_status,
      followup_notes        = coalesce(p_result ->> 'followup_notes', ''),
      result_source         = case when has_result then coalesce(nullif(p_result ->> 'result_source', ''), 'manual') end,
      exam_index_number     = coalesce(p_result ->> 'exam_index_number', ''),
      doe_name              = coalesce(p_result ->> 'doe_name', ''),
      stream                = coalesce(p_result ->> 'stream', ''),
      ict_grade             = v_ict,
      subjects              = v_subjects,
      general_english_grade = coalesce(p_result ->> 'general_english_grade', ''),
      common_general_test   = coalesce(p_result ->> 'common_general_test', ''),
      z_score               = v_z,
      district_rank         = nullif(p_result ->> 'district_rank', '')::integer,
      island_rank           = nullif(p_result ->> 'island_rank', '')::integer,
      result_summary        = v_summary,
      raw_result_paste      = coalesce(p_result ->> 'raw_result_paste', ''),
      consent_at            = v_consent_at,
      -- Checked on doenets.lk or from the student's own form, the same rule as the page.
      result_verified       = v_status = 'found'
                              and coalesce(nullif(p_result ->> 'result_source', ''), 'manual') in ('doenets_paste', 'student_submission'),
      checked_by            = case when has_result then actor else s.checked_by end,
      checked_at            = case when has_result then saved_at else s.checked_at end,
      last_contacted_at     = case when v_status in ('called', 'no_answer') then saved_at else s.last_contacted_at end,
      updated_at            = saved_at
  where s.id = p_student_id;

  return saved_at;
end;
$$;

revoke execute on function public.al_helper_save_result(uuid, jsonb) from public, anon;
grant execute on function public.al_helper_save_result(uuid, jsonb) to authenticated;

-- -----------------------------------------------------------------------------
-- 9. Live updates: student changes and who is online (Supabase Realtime)
-- -----------------------------------------------------------------------------
-- Changes reach each person only for rows their policies let them read.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'al_students'
     ) then
    alter publication supabase_realtime add table public.al_students;
  end if;
end;
$$;

-- The private channel "al-results:<batch id>" is open to the A/L team and that batch's helpers.
create or replace function public.al_realtime_topic_ok(p_topic text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_topic is null or p_topic !~ '^al-results:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return public.has_page('al_results') or public.al_is_helper(substring(p_topic from 12)::uuid);
end;
$$;

revoke execute on function public.al_realtime_topic_ok(text) from public, anon;
grant execute on function public.al_realtime_topic_ok(text) to authenticated;

do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'realtime' and tablename = 'messages') then
    execute 'drop policy if exists "al-results channel: read" on realtime.messages';
    execute 'create policy "al-results channel: read" on realtime.messages for select to authenticated '
            'using ((select public.al_realtime_topic_ok(realtime.topic())))';
    execute 'drop policy if exists "al-results channel: send" on realtime.messages';
    execute 'create policy "al-results channel: send" on realtime.messages for insert to authenticated '
            'with check ((select public.al_realtime_topic_ok(realtime.topic())))';
  end if;
end;
$$;
