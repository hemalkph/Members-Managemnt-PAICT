-- Automation rules (main admins only) and the daily briefing. Safe to run twice.
--
--   automations          A rule and whether it runs. Saving always makes a new version as a draft.
--   automation_versions  What each version does: one trigger, its filter and one to three actions.
--   automation_runs      One row per version, source event and action. This is what stops repeats.
--
-- A rule can only send a notice in the app or give a task. It can't run code, send anything
-- outside the app, pay, approve or change access. automation_effects is the only evaluator:
-- the preview reads it and the real run acts on it, so they can't disagree.

-- 1. Tables -------------------------------------------------------------------------------

create table if not exists public.automations (
  id         uuid primary key default gen_random_uuid(),
  state      text not null default 'draft' check (state in ('draft', 'active', 'paused', 'archived')),
  version    integer not null default 1,
  -- Whoever saved or turned it on last. Runs fail once they are no longer a main admin.
  owner_id   uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists automations_owner_idx on public.automations (owner_id);

create table if not exists public.automation_versions (
  automation_id uuid not null references public.automations (id) on delete cascade,
  version       integer not null,
  name          text not null check (char_length(btrim(name)) between 2 and 100),
  trigger       text not null check (trigger in ('library.final', 'session.published', 'blocker.raised')),
  condition     jsonb not null default '{}'::jsonb,
  actions       jsonb not null,
  saved_by      uuid references public.profiles (id) on delete set null,
  saved_at      timestamptz not null default now(),
  primary key (automation_id, version)
);
create index if not exists automation_versions_saved_by_idx on public.automation_versions (saved_by);

create table if not exists public.automation_runs (
  id            uuid primary key default gen_random_uuid(),
  automation_id uuid not null,
  version       integer not null,
  event_key     text not null,
  step      smallint not null,
  source_id     uuid not null,
  label         text not null,
  state         text not null default 'failed' check (state in ('done', 'failed', 'skipped')),
  -- People told, or the task made.
  told          integer not null default 0,
  task_id       uuid references public.tasks (id) on delete set null,
  error         text,
  attempts      integer not null default 0,
  created_at    timestamptz not null default now(),
  finished_at   timestamptz,
  unique (automation_id, version, event_key, step),
  foreign key (automation_id, version) references public.automation_versions (automation_id, version) on delete cascade
);
create index if not exists automation_runs_recent_idx on public.automation_runs (automation_id, created_at desc);
create index if not exists automation_runs_task_idx on public.automation_runs (task_id);

alter table public.automations enable row level security;
alter table public.automation_versions enable row level security;
alter table public.automation_runs enable row level security;
revoke all on public.automations, public.automation_versions, public.automation_runs from anon, authenticated;
grant select on public.automations, public.automation_versions, public.automation_runs to authenticated;

drop policy if exists "automations read" on public.automations;
create policy "automations read" on public.automations for select to authenticated
  using ((select public.is_main_admin()));
drop policy if exists "automation_versions read" on public.automation_versions;
create policy "automation_versions read" on public.automation_versions for select to authenticated
  using ((select public.is_main_admin()));
drop policy if exists "automation_runs read" on public.automation_runs;
create policy "automation_runs read" on public.automation_runs for select to authenticated
  using ((select public.is_main_admin()));

-- 2. Checking a rule ----------------------------------------------------------------------

create or replace function public.automation_check(p_trigger text, p_condition jsonb, p_actions jsonb)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  a jsonb;
  uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  allowed text[] := case p_trigger
    when 'library.final' then array['medium']
    when 'session.published' then array['class_id']
    when 'blocker.raised' then array['category', 'role_id']
  end;
begin
  if allowed is null then
    raise exception 'Choose what starts the rule.' using errcode = 'P0001';
  end if;
  if p_condition is null or jsonb_typeof(p_condition) <> 'object' or (p_condition - allowed) <> '{}'::jsonb
     or exists (select 1 from jsonb_each(p_condition) e where jsonb_typeof(e.value) <> 'string')
     or coalesce(p_condition ->> 'medium', 'si') not in ('si', 'en')
     or coalesce(p_condition ->> 'category', 'other') not in ('missing_info', 'waiting_on_someone', 'file_problem', 'tools', 'other')
     or coalesce(p_condition ->> 'class_id', gen_random_uuid()::text) !~ uuid_re
     or coalesce(p_condition ->> 'role_id', gen_random_uuid()::text) !~ uuid_re then
    raise exception 'That filter does not fit this rule.' using errcode = 'P0001';
  end if;
  if p_condition ? 'class_id' and not exists (select 1 from public.fee_classes c where c.id = (p_condition ->> 'class_id')::uuid) then
    raise exception 'That class no longer exists.' using errcode = 'P0001';
  end if;
  if p_condition ? 'role_id' and not exists (select 1 from public.roles r where r.id = (p_condition ->> 'role_id')::uuid) then
    raise exception 'That role no longer exists.' using errcode = 'P0001';
  end if;

  if p_actions is null or jsonb_typeof(p_actions) <> 'array' or jsonb_array_length(p_actions) not between 1 and 3 then
    raise exception 'Add one to three actions.' using errcode = 'P0001';
  end if;
  for a in select value from jsonb_array_elements(p_actions) loop
    if jsonb_typeof(a) <> 'object' or coalesce(a ->> 'kind', '') not in ('notify', 'task') then
      raise exception 'A rule can only send a notice or give a task.' using errcode = 'P0001';
    end if;
    if char_length(btrim(coalesce(a ->> 'title', ''))) not between 2 and 100 then
      raise exception 'Write a title of 2 to 100 characters for each action.' using errcode = 'P0001';
    end if;
    if a ->> 'kind' = 'notify' then
      if (a - array['kind', 'title', 'role_id', 'user_id']) <> '{}'::jsonb
         or num_nonnulls(a ->> 'role_id', a ->> 'user_id') <> 1 then
        raise exception 'Choose one role or one member to tell.' using errcode = 'P0001';
      end if;
    else
      if (a - array['kind', 'title', 'user_id', 'note', 'due_days', 'priority']) <> '{}'::jsonb
         or a ->> 'user_id' is null
         or char_length(coalesce(a ->> 'note', '')) > 1000
         or coalesce(a ->> 'priority', 'normal') not in ('normal', 'high')
         or coalesce(a ->> 'due_days', '') !~ '^([0-9]|[12][0-9]|30)$' then
        raise exception 'A task needs a member and 0 to 30 days to finish.' using errcode = 'P0001';
      end if;
    end if;
    if a ->> 'role_id' is not null and (a ->> 'role_id' !~ uuid_re
       or not exists (select 1 from public.roles r where r.id::text = a ->> 'role_id')) then
      raise exception 'That role no longer exists.' using errcode = 'P0001';
    end if;
    if a ->> 'user_id' is not null and (a ->> 'user_id' !~ uuid_re
       or not exists (select 1 from public.profiles p where p.id::text = a ->> 'user_id' and p.is_active)) then
      raise exception 'Choose an active member.' using errcode = 'P0001';
    end if;
  end loop;
end;
$$;
revoke execute on function public.automation_check(text, jsonb, jsonb) from public, anon, authenticated;

-- 3. The evaluator ------------------------------------------------------------------------

-- Source events, read from the records themselves. p_source picks one, else everything since p_since.
-- told: people the app already tells about this event, so a rule never tells them twice.
create or replace function public.automation_events(p_trigger text, p_since timestamptz, p_source uuid default null)
returns table (
  event_key text, source_id uuid, happened_at timestamptz, label text, summary text, link text,
  class_id uuid, role_id uuid, category text, medium text, actor_id uuid, told uuid[])
language sql
stable
security definer
set search_path = ''
as $$
  -- A final library paper. One event per paper, medium and file, so a new file counts again.
  select 'library:' || f.paper_id || ':' || f.medium || ':' || f.file_id, f.file_id, f.chosen_at,
    p.title || case f.medium when 'si' then ' (Sinhala)' else ' (English)' end,
    'The final paper was chosen for the library.', '/library',
    null::uuid, null::uuid, null::text, f.medium, f.chosen_by,
    -- The library's own notice goes to these roles, once per paper and medium.
    array(
      select distinct mr.user_id
      from public.library_labels l
      join public.library_label_roles lr on lr.label_id = l.id
      join public.member_roles mr on mr.role_id = lr.role_id
      where l.notice is not null and not exists (
        select 1 from public.notifications n
        where n.user_id = mr.user_id
          and n.dedupe_key = 'library:' || l.id || ':' || f.paper_id || ':typeset_' || f.medium))
  from public.paper_library_files f
  join public.papers p on p.id = f.paper_id
  where p_trigger = 'library.final' and p.status <> 'cancelled'
    and case when p_source is null then f.chosen_at >= p_since else f.file_id = p_source end
  union all
  -- A published class session. Publishing it again counts only if its start time moved.
  -- shortcut: the last change stands in for the publishing time, add an event table if the preview needs it exact.
  select 'session:' || s.id || ':' || extract(epoch from s.starts_at)::bigint, s.id, s.updated_at,
    b.name || ' · ' || c.name,
    'Class on ' || to_char(s.starts_at at time zone 'Asia/Colombo', 'FMDy FMDD Mon, HH24:MI')
      || case s.mode when 'online' then ', online.' else '.' end, '/week',
    s.class_id, null, null, null, null,
    -- People on duty get their own duty notice.
    array(select distinct x.assignee_id from public.staff_shifts x
          where x.session_id = s.id and x.state = 'published' and x.assignee_id is not null)
  from public.class_sessions s
  join public.fee_classes c on c.id = s.class_id
  join public.batches b on b.id = c.batch_id
  where p_trigger = 'session.published' and s.state in ('published', 'running', 'closed')
    and case when p_source is null then s.updated_at >= p_since else s.id = p_source end
  union all
  -- A blocker on a task or a paper stage. Its note stays with the people on it.
  select 'blocker:' || i.id, i.id, i.created_at,
    coalesce(t.title, p.title),
    coalesce(public.profile_name(i.raised_by), 'A member') || ' is blocked: ' || case i.category
      when 'missing_info' then 'missing information'
      when 'waiting_on_someone' then 'waiting on someone'
      when 'file_problem' then 'a file problem'
      when 'tools' then 'tools or access'
      else 'another reason' end || '.',
    case when i.task_id is not null then '/admin/tasks' else '/papers/' || st.paper_id end,
    null, coalesce(t.role_id, stage_task.role_id), i.category, null, i.raised_by,
    array_remove(array[i.owner_id], null)
  from public.work_issues i
  left join public.tasks t on t.id = i.task_id
  left join public.paper_stages st on st.id = i.stage_id
  left join public.papers p on p.id = st.paper_id
  left join public.tasks stage_task on stage_task.paper_stage_id = i.stage_id
  where p_trigger = 'blocker.raised' and i.kind = 'blocker'
    and case when p_source is null then i.created_at >= p_since else i.id = p_source end;
$$;
revoke execute on function public.automation_events(text, timestamptz, uuid) from public, anon, authenticated;

-- What a rule does for each matching event: one row per action. Reads only.
create or replace function public.automation_effects(
  p_trigger text, p_condition jsonb, p_actions jsonb, p_since timestamptz, p_source uuid default null)
returns table (
  event_key text, source_id uuid, happened_at timestamptz, label text, step smallint, kind text,
  people uuid[], title text, body text, link text, due_days integer, priority text, problem text)
language sql
stable
security definer
set search_path = ''
as $$
  select e.event_key, e.source_id, e.happened_at, e.label, a.n::smallint, a.v ->> 'kind',
    who.ids,
    left(btrim(a.v ->> 'title') || ': ' || e.label, 150),
    concat_ws(E'\n', nullif(btrim(coalesce(a.v ->> 'note', '')), ''), e.summary),
    e.link, (a.v ->> 'due_days')::integer, coalesce(a.v ->> 'priority', 'normal'),
    case
      when a.v ->> 'role_id' is not null and not exists (select 1 from public.roles r where r.id = (a.v ->> 'role_id')::uuid)
        then 'The role to tell no longer exists.'
      when a.v ->> 'user_id' is not null
           and not exists (select 1 from public.profiles p where p.id = (a.v ->> 'user_id')::uuid and p.is_active)
        then 'The member is no longer active.'
    end
  from public.automation_events(p_trigger, p_since, p_source) e
  cross join lateral jsonb_array_elements(p_actions) with ordinality a(v, n)
  cross join lateral (
    select array(
      select p.id from public.profiles p
      where p.is_active
        and case
          when a.v ->> 'user_id' is not null then p.id = (a.v ->> 'user_id')::uuid
          else exists (select 1 from public.member_roles mr where mr.user_id = p.id and mr.role_id = (a.v ->> 'role_id')::uuid)
        end
        -- A notice skips whoever did it and whoever is told anyway. A task always goes to its member.
        and (a.v ->> 'kind' = 'task' or (p.id is distinct from e.actor_id and p.id <> all (e.told)))
      order by p.id) as ids) who
  where (p_condition ->> 'medium' is null or e.medium = p_condition ->> 'medium')
    and (p_condition ->> 'category' is null or e.category = p_condition ->> 'category')
    and (p_condition ->> 'class_id' is null or e.class_id = (p_condition ->> 'class_id')::uuid)
    and (p_condition ->> 'role_id' is null or e.role_id = (p_condition ->> 'role_id')::uuid);
$$;
revoke execute on function public.automation_effects(text, jsonb, jsonb, timestamptz, uuid) from public, anon, authenticated;

-- What the rule would have done in the last seven days. Stable, so Postgres itself refuses any write.
create or replace function public.preview_automation(p_trigger text, p_condition jsonb, p_actions jsonb)
returns table (
  happened_at timestamptz, label text, step smallint, kind text, people text[], title text, body text,
  due_days integer, problem text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_main_admin() then
    raise exception 'Only main admins can use rules.' using errcode = '42501';
  end if;
  perform public.automation_check(p_trigger, p_condition, p_actions);
  return query
    select x.happened_at, x.label, x.step, x.kind,
      array(select coalesce(public.profile_name(u), 'A member') from unnest(x.people) u order by 1),
      x.title, x.body, x.due_days, x.problem
    from public.automation_effects(p_trigger, p_condition, p_actions, now() - interval '7 days') x
    order by x.happened_at desc, x.event_key, x.step
    limit 60;
end;
$$;
revoke execute on function public.preview_automation(text, jsonb, jsonb) from public, anon;
grant execute on function public.preview_automation(text, jsonb, jsonb) to authenticated;

-- 4. Running ------------------------------------------------------------------------------

-- One try at one run. The result and what it did are saved together, or neither is.
create or replace function public.automation_attempt(p_run uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.automation_runs;
  x record;
  v_owner uuid;
  v_task uuid;
  v_state text := 'done';
  v_why text;
  who uuid;
begin
  select * into r from public.automation_runs where id = p_run for update;
  begin
    select a.owner_id into v_owner from public.automations a
    join public.profiles p on p.id = a.owner_id and p.is_active and p.is_admin and p.is_main_admin
    where a.id = r.automation_id;
    if v_owner is null then
      raise exception 'Whoever turned this rule on is no longer a main admin. Turn it on again to take it over.' using errcode = 'P0001';
    end if;

    select e.* into x
    from public.automation_versions v
    cross join lateral public.automation_effects(v.trigger, v.condition, v.actions, '-infinity', r.source_id) e
    where v.automation_id = r.automation_id and v.version = r.version
      and e.event_key = r.event_key and e.step = r.step;
    if not found then
      raise exception 'What started this has changed since.' using errcode = 'P0001';
    end if;
    if x.problem is not null then
      raise exception '%', x.problem using errcode = 'P0001';
    end if;

    -- Anything these writes cause is ignored by the triggers below, so a rule can't set off rules.
    perform set_config('app.automation', 'on', true);
    if x.kind = 'notify' then
      foreach who in array x.people loop
        perform public.notify(who, 'automation.notice', x.title, x.body,
          case
            when x.link = '/admin/tasks' then case when public.user_edits_tasks(who) then x.link end
            -- The paper page opens for its stage owners and for people with the Papers page.
            when x.link like '/papers/%' then (
              select x.link from public.profiles p
              where p.id = who and (
                coalesce(p.page_access ->> 'papers', case when p.is_admin then 'edit' else 'none' end) <> 'none'
                or (p.is_admin and p.is_main_admin)
                or exists (select 1 from public.paper_stages st
                           where st.owner_id = who and st.paper_id::text = substr(x.link, 9))))
            else x.link
          end,
          'auto:' || r.automation_id || ':' || md5(r.event_key || ':' || r.step));
      end loop;
      if cardinality(x.people) = 0 then
        v_state := 'skipped';
        v_why := 'Nobody to tell. They get the usual notice, or nobody has the role.';
      end if;
    else
      insert into public.tasks (title, description, assignee_id, priority, due_date, created_by)
      values (x.title, x.body, x.people[1], x.priority, public.colombo_day(now()) + x.due_days, v_owner)
      returning id into v_task;
    end if;
    perform set_config('app.automation', '', true);

    update public.automation_runs
    set state = v_state, told = case when x.kind = 'notify' then cardinality(x.people) else 0 end, task_id = v_task,
        error = v_why, attempts = attempts + 1, finished_at = now()
    where id = p_run;
    return v_state;
  exception when others then
    update public.automation_runs set state = 'failed', error = left(sqlerrm, 300), attempts = attempts + 1 where id = p_run;
    return 'failed';
  end;
end;
$$;
revoke execute on function public.automation_attempt(uuid) from public, anon, authenticated;

-- A source record changed: run every active rule for it. Never stops the change itself.
-- Trigger arguments: the rule trigger, then the column holding the event's id.
create or replace function public.run_automations()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  x record;
  v_run uuid;
begin
  if coalesce(current_setting('app.automation', true), '') = 'on' then
    return null;
  end if;
  for x in
    select a.id, a.version, e.event_key, e.step, e.source_id, e.label
    from public.automations a
    join public.automation_versions v on v.automation_id = a.id and v.version = a.version
    cross join lateral public.automation_effects(
      v.trigger, v.condition, v.actions, '-infinity', (to_jsonb(new) ->> tg_argv[1])::uuid) e
    where a.state = 'active' and v.trigger = tg_argv[0]
    order by a.created_at, a.id, e.step
  loop
    -- The same event stays done when the rule is edited later.
    continue when exists (
      select 1 from public.automation_runs d
      where d.automation_id = x.id and d.event_key = x.event_key and d.step = x.step and d.state = 'done');
    insert into public.automation_runs (automation_id, version, event_key, step, source_id, label)
    values (x.id, x.version, x.event_key, x.step, x.source_id, left(x.label, 200))
    on conflict (automation_id, version, event_key, step) do nothing
    returning id into v_run;
    if v_run is not null then
      perform public.automation_attempt(v_run);
    end if;
  end loop;
  return null;
exception when others then
  raise warning 'automation rules for % failed: %', tg_argv[0], sqlerrm;
  return null;
end;
$$;
revoke execute on function public.run_automations() from public, anon, authenticated;

create or replace trigger work_issues_automation
  after insert on public.work_issues
  for each row when (new.kind = 'blocker')
  execute function public.run_automations('blocker.raised', 'id');

create or replace trigger class_sessions_automation
  after update of state on public.class_sessions
  for each row when (new.state = 'published' and old.state is distinct from new.state)
  execute function public.run_automations('session.published', 'id');

-- Two triggers, because an insert has no old row to compare with.
create or replace trigger paper_library_files_automation_new
  after insert on public.paper_library_files
  for each row execute function public.run_automations('library.final', 'file_id');
create or replace trigger paper_library_files_automation_changed
  after update of file_id on public.paper_library_files
  for each row when (old.file_id is distinct from new.file_id)
  execute function public.run_automations('library.final', 'file_id');

-- 5. What main admins call ----------------------------------------------------------------

-- Save a new rule or a new version of one. It is a draft until someone turns it on.
create or replace function public.save_automation(
  p_id uuid, p_version integer, p_name text, p_trigger text, p_condition jsonb, p_actions jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  cur public.automations;
begin
  if not public.is_main_admin() then
    raise exception 'Only main admins can use rules.' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 2 and 100 then
    raise exception 'Name the rule in 2 to 100 characters.' using errcode = 'P0001';
  end if;
  perform public.automation_check(p_trigger, p_condition, p_actions);

  if p_id is null then
    insert into public.automations (owner_id) values (me) returning * into cur;
  else
    select * into cur from public.automations where id = p_id and state <> 'archived' for update;
    if not found then
      raise exception 'That rule no longer exists.' using errcode = 'P0001';
    end if;
    if cur.version is distinct from p_version then
      raise exception 'Someone else changed this rule. Reload to see their change.' using errcode = '40001';
    end if;
    update public.automations
    set version = version + 1, state = 'draft', owner_id = me, updated_at = now()
    where id = p_id returning * into cur;
  end if;
  insert into public.automation_versions (automation_id, version, name, trigger, condition, actions, saved_by)
  values (cur.id, cur.version, btrim(p_name), p_trigger, p_condition, p_actions, me);
  return cur.id;
end;
$$;
revoke execute on function public.save_automation(uuid, integer, text, text, jsonb, jsonb) from public, anon;
grant execute on function public.save_automation(uuid, integer, text, text, jsonb, jsonb) to authenticated;

-- Turn a version on, pause it or remove it (its runs are kept).
create or replace function public.set_automation_state(p_id uuid, p_version integer, p_next text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  cur public.automations;
  v public.automation_versions;
begin
  if not public.is_main_admin() then
    raise exception 'Only main admins can use rules.' using errcode = '42501';
  end if;
  if p_next is null or p_next not in ('active', 'paused', 'archived') then
    raise exception 'Turn the rule on, pause it or remove it.' using errcode = 'P0001';
  end if;
  select * into cur from public.automations where id = p_id and state <> 'archived' for update;
  if not found then
    raise exception 'That rule no longer exists.' using errcode = 'P0001';
  end if;
  if cur.version is distinct from p_version then
    raise exception 'Someone else changed this rule. Reload to see their change.' using errcode = '40001';
  end if;
  if p_next = 'active' then
    -- Its role, class or member may be gone since it was saved.
    select * into v from public.automation_versions where automation_id = p_id and version = cur.version;
    perform public.automation_check(v.trigger, v.condition, v.actions);
  end if;
  update public.automations
  set state = p_next, updated_at = now(),
      owner_id = case when p_next = 'active' then (select auth.uid()) else owner_id end
  where id = p_id;
end;
$$;
revoke execute on function public.set_automation_state(uuid, integer, text) from public, anon;
grant execute on function public.set_automation_state(uuid, integer, text) to authenticated;

-- Try a failed run again. Two people retrying at once give one result.
create or replace function public.retry_automation_run(p_run uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.automation_runs;
  a public.automations;
begin
  if not public.is_main_admin() then
    raise exception 'Only main admins can use rules.' using errcode = '42501';
  end if;
  select * into r from public.automation_runs where id = p_run for update;
  if not found or r.state <> 'failed' then
    raise exception 'This run is already finished.' using errcode = 'P0001';
  end if;
  -- Locked, so a pause can't slip in between.
  select * into a from public.automations where id = r.automation_id for share;
  if a.state <> 'active' then
    raise exception 'Turn the rule on before trying this again.' using errcode = 'P0001';
  end if;
  if a.version <> r.version then
    raise exception 'The rule changed since this run, so it can''t be tried again.' using errcode = 'P0001';
  end if;
  return public.automation_attempt(p_run);
end;
$$;
revoke execute on function public.retry_automation_run(uuid) from public, anon;
grant execute on function public.retry_automation_run(uuid) to authenticated;

-- 6. The daily briefing -------------------------------------------------------------------

-- Yesterday's finished work, today's deadlines and what is still open, as Colombo days.
-- Runs with the reader's own rights, and each source is also checked against its page, so a
-- hidden page gives no row at all. "fresh" counts only what came up on the day before p_day,
-- so one problem is new in one briefing and carried over in the next.
create or replace function public.daily_briefing(p_day date)
returns table (section text, key text, total integer, fresh integer, names text[])
language plpgsql
stable
set search_path = ''
as $$
declare
  y date := p_day - 1;
  y_start timestamptz := (p_day - 1)::timestamp at time zone 'Asia/Colombo';
  d_start timestamptz := p_day::timestamp at time zone 'Asia/Colombo';
  d_end timestamptz := (p_day + 1)::timestamp at time zone 'Asia/Colombo';
  sees_tasks boolean := public.has_page('tasks');
  sees_papers boolean := public.has_page('papers');
begin
  if p_day is null or not public.has_page('overview') then
    return;
  end if;

  if sees_tasks then
    -- A paper stage also has a task. It is counted under papers only.
    return query select 'done', 'tasks_done', count(*)::integer, 0, (array_agg(t.title order by t.completed_at desc))[1:3]
      from public.tasks t
      where t.status = 'done' and t.paper_stage_id is null and t.completed_at >= y_start and t.completed_at < d_start;
    return query select 'today', 'tasks_due', count(*)::integer, 0, (array_agg(t.title order by t.priority, t.created_at))[1:3]
      from public.tasks t
      where t.status = 'open' and t.paper_stage_id is null and t.due_date = p_day;
    return query select 'open', 'late_tasks', count(*)::integer, (count(*) filter (where t.due_date = y))::integer,
        (array_agg(t.title order by t.due_date))[1:3]
      from public.tasks t
      where t.status = 'open' and t.paper_stage_id is null and t.due_date < p_day;
  end if;

  if sees_papers then
    return query select 'done', 'stages_done', count(*)::integer, 0, (array_agg(p.title order by s.completed_at desc))[1:3]
      from public.paper_stages s join public.papers p on p.id = s.paper_id
      where s.status = 'done' and s.completed_at >= y_start and s.completed_at < d_start;
    return query select 'today', 'stages_due', count(*)::integer, 0, (array_agg(p.title order by s.position))[1:3]
      from public.paper_stages s join public.papers p on p.id = s.paper_id
      where s.status = 'in_progress' and p.status = 'in_progress' and s.due_date = p_day;
    return query select 'open', 'late_stages', count(*)::integer, (count(*) filter (where s.due_date = y))::integer,
        (array_agg(p.title order by s.due_date))[1:3]
      from public.paper_stages s join public.papers p on p.id = s.paper_id
      where s.status = 'in_progress' and p.status = 'in_progress' and s.due_date < p_day;
  end if;

  if public.has_page('review') then
    return query select 'done', 'work_approved', count(*)::integer, 0, (array_agg(s.title order by s.reviewed_at desc))[1:3]
      from public.submissions s
      where s.status = 'approved' and s.reviewed_at >= y_start and s.reviewed_at < d_start;
    return query select 'open', 'corrections', count(*)::integer,
        (count(*) filter (where i.created_at >= y_start and i.created_at < d_start))::integer,
        (array_agg(s.title order by i.created_at desc))[1:3]
      from public.work_issues i join public.submissions s on s.id = i.submission_id
      where i.kind = 'correction' and i.state <> 'resolved';
  end if;

  if sees_tasks or sees_papers then
    return query select 'open', 'blockers', count(*)::integer,
        (count(*) filter (where i.created_at >= y_start and i.created_at < d_start))::integer,
        (array_agg(coalesce(t.title, p.title) order by i.created_at desc))[1:3]
      from public.work_issues i
      left join public.tasks t on t.id = i.task_id
      left join public.paper_stages st on st.id = i.stage_id
      left join public.papers p on p.id = st.paper_id
      where i.kind = 'blocker' and i.state <> 'resolved'
        and ((i.task_id is not null and sees_tasks) or (i.stage_id is not null and sees_papers));
  end if;

  if public.has_page('class_ops') then
    return query select 'done', 'sessions_held', count(*)::integer, 0, (array_agg(c.name order by s.starts_at))[1:3]
      from public.class_sessions s join public.fee_classes c on c.id = s.class_id
      where s.state = 'closed' and s.starts_at >= y_start and s.starts_at < d_start;
    return query select 'today', 'sessions_today', count(*)::integer, 0, (array_agg(c.name order by s.starts_at))[1:3]
      from public.class_sessions s join public.fee_classes c on c.id = s.class_id
      where s.state in ('published', 'running') and s.starts_at >= d_start and s.starts_at < d_end;
  end if;
end;
$$;
revoke execute on function public.daily_briefing(date) from public, anon;
grant execute on function public.daily_briefing(date) to authenticated;
