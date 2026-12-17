-- Task coordination. Safe to run twice.
--   1. Replies and mentions: task_comments on ordinary tasks, and replies on paper notes.
--   2. Blockers and corrections: work_issues with an append-only history (work_issue_events).
--   3. Prerequisites: an ordinary task waits until every task it needs is done.
--   4. Recurring tasks: task_series, one task per day created seven days ahead.
-- Nothing here writes salary, payroll or a paper's stage.

-- -----------------------------------------------------------------------------
-- 1. Replies and mentions
-- -----------------------------------------------------------------------------
create table if not exists public.task_comments (
  id         uuid primary key default gen_random_uuid(),
  task_id    uuid not null references public.tasks (id) on delete cascade,
  parent_id  uuid references public.task_comments (id) on delete cascade,
  author_id  uuid references public.profiles (id) on delete set null,
  body       text not null check (char_length(trim(body)) between 1 and 2000),
  mentions   uuid[] not null default '{}' check (cardinality(mentions) <= 10),
  -- Files already on the task that the author points to. Opening one rechecks access to the task.
  file_ids   uuid[] not null default '{}' check (cardinality(file_ids) <= 5),
  created_at timestamptz not null default now()
);
create index if not exists task_comments_task_idx on public.task_comments (task_id, created_at);
create index if not exists task_comments_parent_idx on public.task_comments (parent_id);
create index if not exists task_comments_author_idx on public.task_comments (author_id);

alter table public.task_comments enable row level security;
revoke all on public.task_comments from anon;
revoke insert, update, delete, truncate on public.task_comments from authenticated;

-- Whoever can see the task (tasks RLS) sees its thread. Writing goes through post_task_comment().
drop policy if exists "task_comments: read with the task" on public.task_comments;
create policy "task_comments: read with the task" on public.task_comments for select to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_id));

-- The people a task's thread is for: its assignee, who gave it, and anyone who has written in it.
create or replace function public.task_audience(p_task uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select t.assignee_id from public.tasks t where t.id = p_task
  union
  select t.created_by from public.tasks t where t.id = p_task and t.created_by is not null
  union
  select c.author_id from public.task_comments c where c.task_id = p_task and c.author_id is not null;
$$;
revoke execute on function public.task_audience(uuid) from public, anon, authenticated;

create or replace function public.post_task_comment(
  p_task uuid, p_parent uuid, p_body text, p_mentions uuid[] default '{}', p_files uuid[] default '{}')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  t public.tasks;
  new_id uuid;
  wanted uuid[] := coalesce((select array_agg(distinct m) from unnest(p_mentions) m where m is not null), '{}');
  files uuid[] := coalesce((select array_agg(distinct f) from unnest(p_files) f where f is not null), '{}');
  who uuid;
begin
  if me is null or not public.is_active_member() then
    raise exception 'You are not signed in or not allowed to do this.' using errcode = '42501';
  end if;
  select * into t from public.tasks where id = p_task;
  -- A former assignee no longer sees the task, so cannot write in it either.
  if not found or not (t.assignee_id = me or public.has_page('tasks')) then
    raise exception 'You can''t reply on this task.' using errcode = '42501';
  end if;
  if t.paper_stage_id is not null then
    raise exception 'Paper stage tasks are discussed on the paper.' using errcode = '22023';
  end if;
  if p_parent is not null and not exists (select 1 from public.task_comments c where c.id = p_parent and c.task_id = p_task) then
    raise exception 'That reply belongs to another task.' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(wanted) m where m not in (select public.task_audience(p_task))) then
    raise exception 'You can only mention people on this task.' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(files) f
    where not exists (select 1 from public.task_files tf where tf.id = f and tf.task_id = p_task and tf.uploaded_by = me)
  ) then
    raise exception 'You can only attach your own files on this task.' using errcode = '22023';
  end if;

  insert into public.task_comments (task_id, parent_id, author_id, body, mentions, file_ids)
  values (p_task, p_parent, me, trim(p_body), wanted, files)
  returning id into new_id;

  -- Each person once: the people mentioned, the assignee, who gave the task and whoever was replied to. Never the author.
  for who in
    select distinct u from (
      select unnest(wanted) as u
      union all select t.assignee_id
      union all select t.created_by
      union all select c.author_id from public.task_comments c where c.id = p_parent
    ) x
    where u is not null and u <> me
  loop
    perform public.notify(who,
      case when who = any (wanted) then 'task.mention' else 'task.reply' end,
      coalesce(public.profile_name(me), 'Someone') || case when who = any (wanted) then ' mentioned you on: ' else ' replied on: ' end || t.title,
      left(trim(p_body), 140), public.task_link(t), 'task-comment:' || new_id::text || ':' || who::text);
  end loop;
  return new_id;
end;
$$;
revoke execute on function public.post_task_comment(uuid, uuid, text, uuid[], uuid[]) from public, anon;
grant execute on function public.post_task_comment(uuid, uuid, text, uuid[], uuid[]) to authenticated;

-- A task's thread, loaded when its row opens: the comments with author names,
-- the people who can be mentioned, and the caller's own files on the task.
create or replace function public.task_thread(p_task uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null or not exists (
    select 1 from public.tasks t
    where t.id = p_task and (t.assignee_id = me or public.has_page('tasks') or public.has_page('papers'))
  ) then
    raise exception 'You can''t see this task.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'comments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'parentId', c.parent_id, 'authorId', c.author_id,
        'author', coalesce(public.profile_name(c.author_id), 'Former member'),
        'body', c.body, 'createdAt', c.created_at,
        'files', coalesce((
          select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.file_name))
          from public.task_files f where f.id = any (c.file_ids)), '[]'::jsonb)
      ) order by c.created_at)
      from public.task_comments c where c.task_id = p_task), '[]'::jsonb),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('id', u, 'name', public.profile_name(u)))
      from public.task_audience(p_task) u where u <> me), '[]'::jsonb),
    'myFiles', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.file_name) order by f.created_at)
      from public.task_files f where f.task_id = p_task and f.uploaded_by = me), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.task_thread(uuid) from public, anon;
grant execute on function public.task_thread(uuid) to authenticated;

-- Paper notes gain replies. Old notes keep working: they are notes without a parent.
alter table public.paper_notes add column if not exists parent_id uuid references public.paper_notes (id) on delete cascade;
create index if not exists paper_notes_parent_idx on public.paper_notes (parent_id);

create or replace function public.guard_paper_note_reply()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  parent public.paper_notes;
begin
  if new.parent_id is not null then
    select * into parent from public.paper_notes p where p.id = new.parent_id and p.paper_id = new.paper_id;
    if not found then
      raise exception 'That reply belongs to another paper.' using errcode = '22023';
    end if;
    -- One level of replies, about the same stage as the note.
    new.parent_id := coalesce(parent.parent_id, parent.id);
    new.stage := parent.stage;
  end if;
  return new;
end;
$$;
revoke execute on function public.guard_paper_note_reply() from public, anon, authenticated;

create or replace trigger paper_notes_guard_reply
  before insert on public.paper_notes
  for each row execute function public.guard_paper_note_reply();

-- A reply tells whoever wrote the note (the stage owners are told by paper_notes_notify).
create or replace function public.notify_paper_note_reply()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent_author uuid;
begin
  if new.parent_id is null then return null; end if;
  select author_id into parent_author from public.paper_notes where id = new.parent_id;
  if parent_author is not null and parent_author is distinct from new.author_id then
    perform public.notify(parent_author, 'paper.reply',
      coalesce(public.profile_name(new.author_id), 'Someone') || ' replied: ' || (select title from public.papers where id = new.paper_id),
      left(new.body, 160), '/papers/' || new.paper_id::text || '#notes', 'paper-reply:' || new.id::text);
  end if;
  return null;
end;
$$;
revoke execute on function public.notify_paper_note_reply() from public, anon, authenticated;

create or replace trigger paper_notes_notify_reply
  after insert on public.paper_notes
  for each row execute function public.notify_paper_note_reply();

-- -----------------------------------------------------------------------------
-- 2. Blockers and corrections
-- -----------------------------------------------------------------------------
create table if not exists public.work_issues (
  id            uuid primary key default gen_random_uuid(),
  task_id       uuid references public.tasks (id) on delete cascade,
  stage_id      uuid references public.paper_stages (id) on delete cascade,
  submission_id uuid references public.submissions (id) on delete cascade,
  kind          text not null check (kind in ('blocker', 'correction')),
  category      text not null check (category in (
                  'missing_info', 'waiting_on_someone', 'file_problem', 'tools',
                  'accuracy', 'format', 'missing_part', 'language', 'other')),
  severity      text not null default 'normal' check (severity in ('low', 'normal', 'high')),
  raised_by     uuid references public.profiles (id) on delete set null,
  -- Who must act. Null: the unassigned queue for Tasks or Papers editors.
  owner_id      uuid references public.profiles (id) on delete set null,
  note          text check (char_length(note) <= 1000),
  state         text not null default 'open' check (state in ('open', 'acknowledged', 'resolved')),
  version       integer not null default 1,
  reopened      integer not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint work_issues_one_target check (num_nonnulls(task_id, stage_id, submission_id) = 1),
  constraint work_issues_kind_target check ((kind = 'correction') = (submission_id is not null))
);
create index if not exists work_issues_task_idx on public.work_issues (task_id) where task_id is not null;
create index if not exists work_issues_stage_idx on public.work_issues (stage_id) where stage_id is not null;
create index if not exists work_issues_submission_idx on public.work_issues (submission_id) where submission_id is not null;
create index if not exists work_issues_open_idx on public.work_issues (state, kind) where state <> 'resolved';
create index if not exists work_issues_owner_idx on public.work_issues (owner_id);
create index if not exists work_issues_raised_by_idx on public.work_issues (raised_by);

create table if not exists public.work_issue_events (
  id         uuid primary key default gen_random_uuid(),
  issue_id   uuid not null references public.work_issues (id) on delete cascade,
  from_state text,
  to_state   text not null,
  actor_id   uuid references public.profiles (id) on delete set null,
  note       text check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists work_issue_events_issue_idx on public.work_issue_events (issue_id, created_at);
create index if not exists work_issue_events_actor_idx on public.work_issue_events (actor_id);

alter table public.work_issues enable row level security;
alter table public.work_issue_events enable row level security;
revoke all on public.work_issues, public.work_issue_events from anon;
revoke insert, update, delete, truncate on public.work_issues, public.work_issue_events from authenticated;

-- Can the caller act on an issue's source as an editor?
create or replace function public.can_manage_issue(p_issue public.work_issues)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_issue.task_id is not null then public.has_page('tasks', true)
    when p_issue.stage_id is not null then public.has_page('papers', true)
    else public.has_page('review', true)
  end;
$$;
revoke execute on function public.can_manage_issue(public.work_issues) from public, anon, authenticated;

-- Where an issue is looked at.
create or replace function public.work_issue_link(p_issue public.work_issues)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_issue.task_id is not null then (select public.task_link(t) from public.tasks t where t.id = p_issue.task_id)
    when p_issue.stage_id is not null then (select '/papers/' || s.paper_id::text from public.paper_stages s where s.id = p_issue.stage_id)
    else '/work/' || p_issue.submission_id::text
  end;
$$;
revoke execute on function public.work_issue_link(public.work_issues) from public, anon, authenticated;

drop policy if exists "work_issues: people on it and source readers" on public.work_issues;
create policy "work_issues: people on it and source readers" on public.work_issues for select to authenticated
  using (
    raised_by = (select auth.uid())
    or owner_id = (select auth.uid())
    or (task_id is not null and (select public.has_page('tasks')))
    or (stage_id is not null and (select public.has_page('papers')))
    or (submission_id is not null and (select public.has_page('review')))
  );

drop policy if exists "work_issue_events: with the issue" on public.work_issue_events;
create policy "work_issue_events: with the issue" on public.work_issue_events for select to authenticated
  using (exists (select 1 from public.work_issues i where i.id = issue_id));

-- A member raises a blocker on their own task or paper stage. A reviewer with
-- Work review edit tags a correction on a submission, owned by its author.
create or replace function public.raise_work_issue(
  p_target text, p_id uuid, p_kind text, p_category text, p_severity text default 'normal', p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  owner uuid;
  title text;
  link text;
  new_id uuid;
begin
  if me is null or not public.is_active_member() then
    raise exception 'You are not signed in or not allowed to do this.' using errcode = '42501';
  end if;
  if p_kind = 'blocker' and p_target = 'task' then
    select t.created_by, t.title, public.task_link(t) into owner, title, link
    from public.tasks t
    where t.id = p_id and t.paper_stage_id is null and t.status in ('waiting', 'open')
      and (t.assignee_id = me or public.has_page('tasks', true));
    if title is null then raise exception 'You can''t raise a blocker on this task.' using errcode = '42501'; end if;
  elsif p_kind = 'blocker' and p_target = 'stage' then
    select p.created_by, p.title, '/papers/' || p.id::text into owner, title, link
    from public.paper_stages s join public.papers p on p.id = s.paper_id
    where s.id = p_id and s.status in ('waiting', 'in_progress')
      and (s.owner_id = me or public.has_page('papers', true));
    if title is null then raise exception 'You can''t raise a blocker on this stage.' using errcode = '42501'; end if;
  elsif p_kind = 'correction' and p_target = 'submission' then
    if not public.has_page('review', true) then
      raise exception 'Only reviewers can tag corrections.' using errcode = '42501';
    end if;
    select s.user_id, s.title, '/work/' || s.id::text into owner, title, link from public.submissions s where s.id = p_id;
    if title is null then raise exception 'That work was not found.' using errcode = '22023'; end if;
  else
    raise exception 'Unknown issue.' using errcode = '22023';
  end if;

  insert into public.work_issues (task_id, stage_id, submission_id, kind, category, severity, raised_by, owner_id, note)
  values (
    case when p_target = 'task' then p_id end,
    case when p_target = 'stage' then p_id end,
    case when p_target = 'submission' then p_id end,
    p_kind, p_category, coalesce(p_severity, 'normal'), me,
    case when owner = me then null else owner end,
    nullif(trim(coalesce(p_note, '')), ''))
  returning id into new_id;
  insert into public.work_issue_events (issue_id, from_state, to_state, actor_id, note)
  values (new_id, null, 'open', me, nullif(trim(coalesce(p_note, '')), ''));

  if owner is not null and owner <> me then
    perform public.notify(owner,
      'issue.' || p_kind,
      case when p_kind = 'blocker' then coalesce(public.profile_name(me), 'A member') || ' is blocked on: ' else 'To correct: ' end || title,
      nullif(trim(coalesce(p_note, '')), ''), link, 'issue:' || new_id::text || ':1');
  end if;
  return new_id;
end;
$$;
revoke execute on function public.raise_work_issue(text, uuid, text, text, text, text) from public, anon;
grant execute on function public.raise_work_issue(text, uuid, text, text, text, text) to authenticated;

-- Move an issue on. p_version must be the version the caller saw, so two people
-- acknowledging at once give one acknowledgement. Resolving needs a note.
create or replace function public.transition_work_issue(p_id uuid, p_version integer, p_next text, p_note text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  i public.work_issues;
  note text := nullif(trim(coalesce(p_note, '')), '');
  allowed boolean;
  tell uuid;
begin
  if me is null or not public.is_active_member() then
    raise exception 'You are not signed in or not allowed to do this.' using errcode = '42501';
  end if;
  select * into i from public.work_issues where id = p_id for update;
  if not found then raise exception 'That issue was not found.' using errcode = '22023'; end if;
  if i.version <> p_version then
    raise exception 'Someone else changed this first. Refresh to see it.' using errcode = '40001';
  end if;
  if p_next = 'resolved' and note is null then
    raise exception 'Say how it was resolved.' using errcode = '22023';
  end if;
  if not ((i.state = 'open' and p_next in ('acknowledged', 'resolved'))
       or (i.state = 'acknowledged' and p_next = 'resolved')
       or (i.state = 'resolved' and p_next = 'open')) then
    raise exception 'That change is not possible now.' using errcode = '22023';
  end if;
  allowed := public.can_manage_issue(i)
    or (i.owner_id = me and p_next in ('acknowledged', 'resolved'))
    or (i.raised_by = me and p_next in ('resolved', 'open'));
  if not allowed then
    raise exception 'You can''t change this issue.' using errcode = '42501';
  end if;

  update public.work_issues
  set state = p_next, version = version + 1, updated_at = now(),
      reopened = reopened + case when p_next = 'open' then 1 else 0 end
  where id = p_id;
  insert into public.work_issue_events (issue_id, from_state, to_state, actor_id, note) values (p_id, i.state, p_next, me, note);

  -- One notification per change, to the other side.
  tell := case when me = i.raised_by then i.owner_id else i.raised_by end;
  if tell is not null and tell <> me then
    perform public.notify(tell, 'issue.' || p_next,
      case p_next when 'acknowledged' then 'Seen: your ' when 'resolved' then 'Resolved: your ' else 'Reopened: ' end
        || case when i.kind = 'blocker' then 'blocker' else 'correction' end,
      note, public.work_issue_link(i), 'issue:' || p_id::text || ':' || (i.version + 1)::text);
  end if;
  return i.version + 1;
end;
$$;
revoke execute on function public.transition_work_issue(uuid, integer, text, text) from public, anon;
grant execute on function public.transition_work_issue(uuid, integer, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Prerequisites for ordinary tasks
-- -----------------------------------------------------------------------------
create table if not exists public.task_dependencies (
  task_id     uuid not null references public.tasks (id) on delete cascade,
  -- A task others wait for cannot be deleted until it is taken out of them.
  requires_id uuid not null references public.tasks (id) on delete restrict,
  created_at  timestamptz not null default now(),
  primary key (task_id, requires_id),
  constraint task_dependencies_not_self check (task_id <> requires_id)
);
create index if not exists task_dependencies_requires_idx on public.task_dependencies (requires_id);

alter table public.task_dependencies enable row level security;
revoke all on public.task_dependencies from anon;
revoke insert, update, delete, truncate on public.task_dependencies from authenticated;

drop policy if exists "task_dependencies: read with the task" on public.task_dependencies;
create policy "task_dependencies: read with the task" on public.task_dependencies for select to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_id));

create or replace function public.set_task_prerequisites(p_task uuid, p_requires uuid[])
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  wanted uuid[] := coalesce((select array_agg(distinct r) from unnest(p_requires) r where r is not null), '{}');
  t public.tasks;
  next_status text;
begin
  if not public.has_page('tasks', true) then
    raise exception 'You are not signed in or not allowed to do this.' using errcode = '42501';
  end if;
  -- One graph edit at a time, so two opposite links made together can't both pass the cycle check.
  perform pg_advisory_xact_lock(hashtext('public.task_dependencies'));
  select * into t from public.tasks where id = p_task for update;
  if not found or t.paper_stage_id is not null then
    raise exception 'Only ordinary tasks can wait for other tasks.' using errcode = '22023';
  end if;
  if t.status not in ('waiting', 'open') then
    raise exception 'Only open tasks can wait for other tasks.' using errcode = '22023';
  end if;
  if p_task = any (wanted) then
    raise exception 'A task can''t wait for itself.' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(wanted) r left join public.tasks x on x.id = r
    where x.id is null or x.paper_stage_id is not null or x.status = 'cancelled'
  ) then
    raise exception 'A task can only wait for open or finished ordinary tasks.' using errcode = '22023';
  end if;
  if exists (
    with recursive reach(id) as (
      select unnest(wanted)
      union
      select d.requires_id from public.task_dependencies d join reach on d.task_id = reach.id
    )
    select 1 from reach where id = p_task
  ) then
    raise exception 'Those tasks already wait for this one.' using errcode = '22023';
  end if;

  delete from public.task_dependencies where task_id = p_task and requires_id <> all (wanted);
  insert into public.task_dependencies (task_id, requires_id)
  select p_task, r from unnest(wanted) r
  on conflict do nothing;

  next_status := case
    when exists (select 1 from unnest(wanted) r join public.tasks x on x.id = r where x.status <> 'done') then 'waiting'
    else 'open' end;
  if next_status is distinct from t.status then
    update public.tasks set status = next_status where id = p_task;
  end if;
  return next_status;
end;
$$;
revoke execute on function public.set_task_prerequisites(uuid, uuid[]) from public, anon;
grant execute on function public.set_task_prerequisites(uuid, uuid[]) to authenticated;

-- Before a status change: a waiting task can't start early, and a task others wait for can't be cancelled.
create or replace function public.guard_task_dependencies()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    if old.status = 'waiting' and new.status in ('open', 'done') and exists (
      select 1 from public.task_dependencies d join public.tasks r on r.id = d.requires_id
      where d.task_id = new.id and r.status <> 'done'
    ) then
      raise exception 'Finish the tasks this one waits for first.' using errcode = '22023';
    end if;
    if new.status = 'cancelled' and exists (
      select 1 from public.task_dependencies d join public.tasks c on c.id = d.task_id
      where d.requires_id = new.id and c.status in ('waiting', 'open')
    ) then
      raise exception 'Other tasks wait for this one. Take it out of them first.' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.guard_task_dependencies() from public, anon, authenticated;

create or replace trigger tasks_guard_dependencies
  before update of status on public.tasks
  for each row execute function public.guard_task_dependencies();

-- After a status change: open the tasks that waited for this one, once, or send them back to waiting.
create or replace function public.release_dependent_tasks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.tasks;
begin
  if new.status = 'done' and old.status is distinct from 'done' then
    for c in
      update public.tasks x set status = 'open'
      where x.status = 'waiting'
        and x.id in (select d.task_id from public.task_dependencies d where d.requires_id = new.id)
        and not exists (
          select 1 from public.task_dependencies d join public.tasks r on r.id = d.requires_id
          where d.task_id = x.id and r.status <> 'done' and r.id <> new.id)
      returning x.*
    loop
      perform public.notify(c.assignee_id, 'task.ready', 'Ready to start: ' || c.title, null,
        public.task_link(c), 'task-ready:' || c.id::text || ':' || floor(extract(epoch from now()))::text);
    end loop;
  elsif old.status = 'done' and new.status is distinct from 'done' then
    -- Undone: tasks that had not started go back to waiting. Ones with work keep going and their giver is told.
    update public.tasks x set status = 'waiting'
    where x.status = 'open'
      and x.id in (select d.task_id from public.task_dependencies d where d.requires_id = new.id)
      and not exists (select 1 from public.submissions s where s.task_id = x.id)
      and not exists (select 1 from public.task_files f where f.task_id = x.id and f.kind = 'work');
    for c in
      select x.* from public.tasks x
      where x.status in ('open', 'done')
        and x.id in (select d.task_id from public.task_dependencies d where d.requires_id = new.id)
    loop
      if c.created_by is not null then
        perform public.notify(c.created_by, 'task.prerequisite_reopened', 'Check: ' || c.title,
          '"' || new.title || '" was reopened after this task started.', '/admin/tasks',
          'task-recheck:' || c.id::text || ':' || floor(extract(epoch from now()))::text);
      end if;
    end loop;
  end if;
  return null;
end;
$$;
revoke execute on function public.release_dependent_tasks() from public, anon, authenticated;

create or replace trigger tasks_release_dependents
  after update of status on public.tasks
  for each row execute function public.release_dependent_tasks();

-- -----------------------------------------------------------------------------
-- 4. Recurring tasks
-- -----------------------------------------------------------------------------
create table if not exists public.task_series (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(trim(title)) between 2 and 200),
  description text check (char_length(description) <= 4000),
  assignee_id uuid not null references public.profiles (id) on delete cascade,
  role_id     uuid references public.roles (id) on delete set null,
  type_id     uuid references public.task_types (id) on delete set null,
  details     jsonb not null default '[]'::jsonb check (jsonb_typeof(details) = 'array' and jsonb_array_length(details) <= 20),
  priority    text not null default 'normal' check (priority in ('normal', 'high')),
  quantity    integer check (quantity > 0),
  frequency   text not null check (frequency in ('weekly', 'monthly')),
  -- ISO weekdays: 1 Monday … 7 Sunday.
  weekdays    smallint[] not null default '{}',
  month_day   smallint check (month_day between 1 and 31),
  starts_on   date not null,
  ends_on     date,
  paused      boolean not null default false,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint task_series_rule check (
    (frequency = 'weekly' and cardinality(weekdays) between 1 and 7 and weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[])
    or (frequency = 'monthly' and month_day is not null)),
  constraint task_series_dates check (ends_on is null or ends_on >= starts_on)
);
create index if not exists task_series_assignee_idx on public.task_series (assignee_id);
create index if not exists task_series_created_by_idx on public.task_series (created_by);
create index if not exists task_series_role_idx on public.task_series (role_id);
create index if not exists task_series_type_idx on public.task_series (type_id);

create table if not exists public.task_occurrences (
  series_id  uuid not null references public.task_series (id) on delete cascade,
  day        date not null,
  task_id    uuid references public.tasks (id) on delete set null,
  -- Why no task was made, for an editor to fix.
  error      text,
  created_at timestamptz not null default now(),
  primary key (series_id, day)
);
create index if not exists task_occurrences_task_idx on public.task_occurrences (task_id);

alter table public.task_series enable row level security;
alter table public.task_occurrences enable row level security;
revoke all on public.task_series, public.task_occurrences from anon;
revoke insert, update, delete, truncate on public.task_occurrences from authenticated;

drop policy if exists "task_series: tasks readers" on public.task_series;
create policy "task_series: tasks readers" on public.task_series for select to authenticated
  using ((select public.has_page('tasks')));
drop policy if exists "task_series: tasks editors insert" on public.task_series;
create policy "task_series: tasks editors insert" on public.task_series for insert to authenticated
  with check ((select public.has_page('tasks', true)) and created_by = (select auth.uid()));
drop policy if exists "task_series: tasks editors update" on public.task_series;
create policy "task_series: tasks editors update" on public.task_series for update to authenticated
  using ((select public.has_page('tasks', true))) with check ((select public.has_page('tasks', true)));
drop policy if exists "task_series: tasks editors delete" on public.task_series;
create policy "task_series: tasks editors delete" on public.task_series for delete to authenticated
  using ((select public.has_page('tasks', true)));

drop policy if exists "task_occurrences: tasks readers" on public.task_occurrences;
create policy "task_occurrences: tasks readers" on public.task_occurrences for select to authenticated
  using ((select public.has_page('tasks')));

-- The days a series falls on between two days. Must agree with lib/tasks/recurrence.ts.
-- Monthly on the 29th to 31st falls on the last day of shorter months.
create or replace function public.task_series_days(p_series public.task_series, p_from date, p_to date)
returns setof date
language sql
stable
set search_path = ''
as $$
  select d::date
  from generate_series(greatest(p_from, p_series.starts_on), least(p_to, coalesce(p_series.ends_on, p_to)), interval '1 day') d
  where case p_series.frequency
    when 'weekly' then extract(isodow from d)::smallint = any (p_series.weekdays)
    else extract(day from d) = least(p_series.month_day,
           extract(day from (date_trunc('month', d) + interval '1 month - 1 day')))
  end;
$$;
revoke execute on function public.task_series_days(public.task_series, date, date) from public, anon;
grant execute on function public.task_series_days(public.task_series, date, date) to authenticated;

-- Can this person still give tasks? (The cron job has no signed-in user, so has_page can't be used.)
create or replace function public.user_edits_tasks(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select p.is_active and (
      (p.is_admin and p.is_main_admin)
      or (p.is_admin and coalesce(p.page_access ->> 'tasks', 'edit') = 'edit')
      or (not p.is_admin and p.page_access ->> 'tasks' = 'edit'))
    from public.profiles p where p.id = p_user), false);
$$;
revoke execute on function public.user_edits_tasks(uuid) from public, anon, authenticated;

-- Make the tasks for every active series up to p_until (seven days ahead by default).
-- Each series and day gets one task at most, however often this runs.
-- Running it by hand also retries the days that failed.
create or replace function public.generate_recurring_tasks(p_until date default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Colombo')::date;
  until date := least(coalesce(p_until, today + 7), today + 31);
  s public.task_series;
  d date;
  why text;
  made integer := 0;
  new_task uuid;
begin
  if (select auth.uid()) is not null and not public.has_page('tasks', true) then
    raise exception 'You are not signed in or not allowed to do this.' using errcode = '42501';
  end if;
  for s in select * from public.task_series where not paused and (ends_on is null or ends_on >= today) loop
    for d in select public.task_series_days(s, today, until) loop
      -- A new day, or one that failed before and is tried again. A made task that was later deleted stays deleted.
      insert into public.task_occurrences (series_id, day) values (s.id, d)
      on conflict (series_id, day) do update set error = null where public.task_occurrences.error is not null;
      if not found then continue; end if;

      why := case
        when s.created_by is null or not public.user_edits_tasks(s.created_by) then 'Whoever set this up can no longer give tasks.'
        when not exists (select 1 from public.profiles p where p.id = s.assignee_id and p.is_active) then 'The member is no longer active.'
        when s.type_id is not null and exists (
          select 1 from public.task_types tt, jsonb_array_elements(tt.fields) f
          where tt.id = s.type_id and coalesce((f ->> 'required')::boolean, false)
            and not exists (
              select 1 from jsonb_array_elements(s.details) v
              where v ->> 'id' = f ->> 'id' and nullif(trim(coalesce(v ->> 'value', '')), '') is not null)
        ) then 'The task type now needs fields this series does not fill in.'
      end;
      if why is not null then
        update public.task_occurrences set error = why where series_id = s.id and day = d;
        continue;
      end if;

      insert into public.tasks (title, description, assignee_id, role_id, type_id, details, priority, quantity, due_date, created_by)
      values (s.title, s.description, s.assignee_id, s.role_id, s.type_id, s.details, s.priority, s.quantity, d, s.created_by)
      returning id into new_task;
      update public.task_occurrences set task_id = new_task where series_id = s.id and day = d;
      made := made + 1;
    end loop;
  end loop;
  return made;
end;
$$;
revoke execute on function public.generate_recurring_tasks(date) from public, anon;
grant execute on function public.generate_recurring_tasks(date) to authenticated;

-- Daily at 6:30 Sri Lanka time (01:00 UTC). Scheduling the same name again replaces it.
select cron.schedule('recurring-tasks', '0 1 * * *', $$ select public.generate_recurring_tasks(); $$);
