-- =============================================================================
-- The student form: a student reports a problem on a public page, gets the ticket number and a secret link that
-- shows only that ticket, and gives stars when it is resolved. Safe to run twice.
--
-- Nothing here is open to the public. The student page calls these functions from our server with the service key,
-- so knowing the database address is not enough to send anything in, or to read anything out.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. What an issue needs for it
-- -----------------------------------------------------------------------------
-- link: the random end of the student's own address for this ticket. The team sends it, so the team can read it.
alter table public.student_issues add column if not exists link uuid not null default gen_random_uuid();
alter table public.student_issues add column if not exists from_student boolean not null default false;
alter table public.student_issues add column if not exists photo boolean not null default false;
create unique index if not exists student_issues_link_key on public.student_issues (link);

-- One row: is the form open.
create table if not exists public.student_help_settings (
  only_row   boolean primary key default true check (only_row),
  is_open    boolean not null default true,
  changed_by uuid references public.profiles (id) on delete set null,
  changed_at timestamptz not null default now()
);
insert into public.student_help_settings (only_row) values (true) on conflict (only_row) do nothing;

-- Who sent something lately, only to stop floods and to find the rest of a flood. sender is a scrambled internet
-- address, and rows go after two weeks.
create table if not exists public.student_help_sent (
  id     bigint generated always as identity primary key,
  sender text not null check (char_length(sender) between 1 and 100),
  phone  text not null check (char_length(phone) <= 15),
  issue_id uuid references public.student_issues (id) on delete cascade,
  at     timestamptz not null default now()
);
create index if not exists student_help_sent_at_idx on public.student_help_sent (at);
create unique index if not exists student_help_sent_issue_key on public.student_help_sent (issue_id);

-- Connections that may not send for a while. Short, because a school or a mobile network can share one.
create table if not exists public.student_help_blocked (
  sender text primary key,
  until  timestamptz not null
);

-- Stars are not on the issue itself, because the whole team can read issues and only main admins see stars.
create table if not exists public.student_issue_stars (
  issue_id  uuid primary key references public.student_issues (id) on delete cascade,
  stars     smallint not null check (stars between 1 and 5),
  solved_by uuid references public.profiles (id) on delete set null,
  at        timestamptz not null default now()
);
create index if not exists student_issue_stars_solved_by_idx on public.student_issue_stars (solved_by);

alter table public.student_help_settings enable row level security;
alter table public.student_help_sent enable row level security;
alter table public.student_issue_stars enable row level security;
alter table public.student_help_blocked enable row level security;
revoke all on table public.student_help_settings, public.student_help_sent, public.student_issue_stars, public.student_help_blocked from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. The student's side
-- -----------------------------------------------------------------------------
create or replace function public.student_help_open()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select s.is_open from public.student_help_settings s), false);
$$;

-- Answers one of:
--   ticket and link   saved (or saved already, when the same press arrives twice)
--   have              this student already has an open ticket about this. No link: whoever typed it may be someone else
--   stop              closed, many (too many from here) or busy (too many from everybody)
create or replace function public.student_help_send(
  p_id uuid,
  p_sender text,
  p_year integer,
  p_name text,
  p_phone text,
  p_student_no text,
  p_kind text,
  p_details text,
  p_photo boolean default false,
  -- The student saw the ticket they have and says this is a different problem.
  p_other boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  i public.student_issues;
  full_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  words text := btrim(coalesce(p_details, ''));
  sid text := nullif(btrim(coalesce(p_student_no, '')), '');
  have text;
begin
  if not public.student_help_open() then
    return jsonb_build_object('stop', 'closed');
  end if;
  if p_year is null or full_name = '' or words = '' or p_phone is null or p_phone !~ '^[0-9]{9,15}$'
     or sid !~ '^[0-9]{4,10}$' or p_kind is null or p_kind not in ('tute', 'post', 'payment', 'lms', 'paper', 'other') then
    raise exception 'Please check the form.' using errcode = '22023';
  end if;
  -- Two presses from one number wait for each other.
  perform pg_advisory_xact_lock(hashtextextended('student_help ' || p_phone, 0));

  select * into i from public.student_issues x where x.id = p_id;
  if i.id is not null then
    if not i.from_student or i.phone is distinct from p_phone then
      raise exception 'This could not be saved. Please try again.' using errcode = '22023';
    end if;
    return jsonb_build_object('ticket', i.ticket, 'link', i.link);
  end if;

  select x.ticket into have
    from public.student_issues x
    where x.phone = p_phone and x.kind = p_kind and x.status <> 'resolved' and x.removed_at is null
      and lower(x.student_name) = lower(full_name)
      and (not coalesce(p_other, false) or lower(x.details) = lower(words))
    order by x.no desc limit 1;
  if have is not null then
    return jsonb_build_object('have', have);
  end if;

  delete from public.student_help_sent where at < now() - interval '14 days';
  -- The sender is not told about a block, only to write on WhatsApp, which is right for a real student too.
  if exists (select 1 from public.student_help_blocked b where b.sender = p_sender and b.until > now()) then
    return jsonb_build_object('stop', 'many');
  end if;
  -- Many phones share one internet address, so that limit is wide and the one for a number is narrow.
  if (select count(*) from public.student_help_sent s where s.phone = p_phone and s.at > now() - interval '1 day') >= 5
     or (select count(*) from public.student_help_sent s where s.sender = p_sender and s.at > now() - interval '1 hour') >= 40 then
    return jsonb_build_object('stop', 'many');
  end if;
  if (select count(*) from public.student_help_sent s where s.at > now() - interval '1 hour') >= 300 then
    return jsonb_build_object('stop', 'busy');
  end if;

  insert into public.student_issues (id, exam_year, student_name, phone, student_no, kind, details, from_student, photo)
    values (p_id, p_year, full_name, p_phone, sid, p_kind, words, true, coalesce(p_photo, false))
    returning * into i;
  insert into public.student_issue_entries (issue_id, kind, author_name) values (i.id, 'recorded', 'Student');
  insert into public.student_help_sent (sender, phone, issue_id) values (p_sender, p_phone, i.id);
  return jsonb_build_object('ticket', i.ticket, 'link', i.link);
end;
$$;

-- What the holder of the link sees. Never a name, a number, a note or who works on it. The words only when the
-- student wrote them: the team's own words are for the team.
create or replace function public.student_help_ticket(p_link uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
      'ticket', i.ticket,
      'kind', i.kind,
      'words', case when i.from_student then i.details end,
      -- Blocked is our word for our own problem. For the student we are still working on it.
      'status', case i.status when 'blocked' then 'in_progress' else i.status end,
      'received', i.reported_on,
      'working', (select (max(e.at) at time zone 'Asia/Colombo')::date from public.student_issue_entries e
                  where e.issue_id = i.id and e.removed_at is null and e.field = 'status' and e.new_value = 'in_progress'),
      'resolved', (i.solved_at at time zone 'Asia/Colombo')::date,
      'waybill', i.waybill,
      -- Stars from before the ticket was opened again do not count for the new answer.
      'stars', case when i.status = 'resolved' then
                 (select s.stars from public.student_issue_stars s where s.issue_id = i.id and (i.solved_at is null or s.at >= i.solved_at)) end)
    from public.student_issues i
    where i.link = p_link and i.removed_at is null;
$$;

-- One rating for each time the ticket is resolved. False when it is not the moment for it.
create or replace function public.student_help_rate(p_link uuid, p_stars integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  i public.student_issues;
begin
  if p_stars is null or p_stars not between 1 and 5 then
    raise exception 'Choose 1 to 5 stars.' using errcode = '22023';
  end if;
  select * into i from public.student_issues where link = p_link and removed_at is null for update;
  if i.id is null or i.status <> 'resolved' then
    return false;
  end if;
  insert into public.student_issue_stars as s (issue_id, stars, solved_by) values (i.id, p_stars, i.solved_by)
    on conflict (issue_id) do update set stars = excluded.stars, solved_by = excluded.solved_by, at = now()
      where s.at < i.solved_at;
  return found;
end;
$$;

-- It is still wrong: the ticket opens again with what the student wrote, and the person who had it is told.
create or replace function public.student_help_again(p_link uuid, p_body text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  i public.student_issues;
  words text := btrim(coalesce(p_body, ''));
begin
  if words = '' or char_length(words) > 1000 then
    raise exception 'Write what is still wrong.' using errcode = '22023';
  end if;
  select * into i from public.student_issues where link = p_link and removed_at is null for update;
  if i.id is null or i.status <> 'resolved' then
    return false;
  end if;
  update public.student_issues
    set status = 'pending', solved_by = null, solved_at = null, later_until = null, tutes_done = '{}',
        waiting_since = public.colombo_today(), updated_at = now()
    where id = i.id;
  insert into public.student_issue_entries (issue_id, kind, author_name, body, field, old_value, new_value)
    values (i.id, 'reopened', 'Student', words, 'status', 'resolved', 'pending');
  if public.student_issues_on_team(i.holder) then
    perform public.notify(i.holder, 'issue.passed', 'The student says ' || i.ticket || ' is not done', i.student_name || ', ' || words,
      '/admin/issues?open=' || i.id, null);
  end if;
  return true;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. The team's side
-- -----------------------------------------------------------------------------
create or replace function public.student_help_setup()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r text := public.student_issues_need();
begin
  return jsonb_build_object(
    'open', public.student_help_open(),
    -- Open reports where our records have the student ID under another name: issue id to that name.
    'names', (
      select coalesce(jsonb_object_agg(i.id, m.name), '{}')
      from public.student_issues i
      cross join lateral (
        select min(s.full_name) as name, bool_or(lower(s.full_name) = lower(i.student_name)) as same
        from public.mark_students s where s.student_no = i.student_no
      ) m
      where i.from_student and i.status <> 'resolved' and i.removed_at is null and m.name is not null and not m.same
    )
  ) || case when r = 'owner' then jsonb_build_object(
    'stars', (select coalesce(jsonb_object_agg(s.issue_id, s.stars), '{}') from public.student_issue_stars s
              join public.student_issues i on i.id = s.issue_id and i.removed_at is null),
    'people', (select coalesce(jsonb_object_agg(p.solved_by, jsonb_build_object('stars', p.stars, 'n', p.n)), '{}')
               from (select s.solved_by, round(avg(s.stars), 1) as stars, count(*) as n
                     from public.student_issue_stars s
                     join public.student_issues i on i.id = s.issue_id and i.removed_at is null
                     where s.solved_by is not null group by s.solved_by) p)
  ) else '{}' end;
end;
$$;

create or replace function public.student_help_switch(p_open boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.student_issues_need(true);
  update public.student_help_settings
    set is_open = p_open, changed_by = (select auth.uid()), changed_at = now()
    where only_row and is_open is distinct from p_open;
  if found then
    perform public.write_activity('student_issue.form', 'student_issues', 'form', null,
      case when p_open then 'Opened the student form' else 'Closed the student form' end, jsonb_build_object('open', p_open));
  end if;
end;
$$;

-- A flood of made-up reports. All three are only for main admins.

-- Reports nobody on the team has touched: still pending, no name on it, and only the student's own lines.
create or replace function public.student_help_untouched(i public.student_issues)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select i.from_student and i.status = 'pending' and i.holder is null and i.removed_at is null
    and not exists (select 1 from public.student_issue_entries e
                    where e.issue_id = i.id and e.removed_at is null and e.author is not null);
$$;

-- What came from the same connection within a day of this report. Null when that is not known any more.
create or replace function public.student_help_sender(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.student_help_sent;
begin
  if public.student_issues_need() <> 'owner' then
    return null;
  end if;
  select * into s from public.student_help_sent x where x.issue_id = p_id;
  if s.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'blocked', exists (select 1 from public.student_help_blocked b where b.sender = s.sender and b.until > now()),
    'reports', (
      select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'ticket', r.ticket, 'name', r.student_name, 'details', r.details) order by r.no desc), '[]')
      from (select i.* from public.student_help_sent x join public.student_issues i on i.id = x.issue_id
            where x.sender = s.sender and x.at between s.at - interval '1 day' and s.at + interval '1 day'
              and public.student_help_untouched(i)
            order by i.no desc limit 100) r)
  );
end;
$$;

-- Removes the reports the main admin saw and chose. One that somebody has started on since then stays.
-- The answer is the ones removed. student_issues_undo puts them back.
create or replace function public.student_help_remove(p_ids uuid[])
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  i public.student_issues;
  gone uuid[] := '{}';
begin
  perform public.student_issues_need(true);
  if coalesce(cardinality(p_ids), 0) > 100 then
    raise exception 'Remove 100 at a time.' using errcode = '22023';
  end if;
  for i in select * from public.student_issues x where x.id = any (p_ids) order by x.id for update loop
    if public.student_help_untouched(i) then
      update public.student_issues set removed_at = now(), updated_at = now() where id = i.id;
      perform public.student_issue_log(i.id, 'removed', public.student_issue_was(i));
      gone := gone || i.id;
    end if;
  end loop;
  return gone;
end;
$$;

-- Stops new reports from the connection of this report for one day, or lets it send again.
create or replace function public.student_help_block(p_id uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  who text;
begin
  perform public.student_issues_need(true);
  select x.sender into who from public.student_help_sent x where x.issue_id = p_id;
  if who is null then
    raise exception 'This report is too old to know where it came from.' using errcode = '22023';
  end if;
  if p_on then
    insert into public.student_help_blocked (sender, until) values (who, now() + interval '1 day')
      on conflict (sender) do update set until = excluded.until;
  else
    delete from public.student_help_blocked where sender = who;
  end if;
  perform public.write_activity('student_issue.form', 'student_issues', 'form', null,
    case when p_on then 'Blocked a sender of the student form for a day' else 'Let a sender of the student form send again' end,
    jsonb_build_object('blocked', p_on, 'issue', p_id));
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Photos: one for an issue, named after it. Our server puts it there, the team reads it, nobody else can.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('issue-photos', 'issue-photos', false, 1572864, array['image/jpeg'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "issue photos: team reads" on storage.objects;
create policy "issue photos: team reads" on storage.objects
  for select to authenticated
  using (bucket_id = 'issue-photos' and (select public.student_issues_role()) is not null);

-- -----------------------------------------------------------------------------
-- 5. Who can call what
-- -----------------------------------------------------------------------------
revoke all on function public.student_help_open() from public, anon, authenticated;
revoke all on function public.student_help_send(uuid, text, integer, text, text, text, text, text, boolean, boolean) from public, anon, authenticated;
revoke all on function public.student_help_ticket(uuid) from public, anon, authenticated;
revoke all on function public.student_help_rate(uuid, integer) from public, anon, authenticated;
revoke all on function public.student_help_again(uuid, text) from public, anon, authenticated;
revoke all on function public.student_help_setup() from public, anon;
revoke all on function public.student_help_switch(boolean) from public, anon;
revoke all on function public.student_help_untouched(public.student_issues) from public, anon, authenticated;
revoke all on function public.student_help_sender(uuid) from public, anon;
revoke all on function public.student_help_remove(uuid[]) from public, anon;
revoke all on function public.student_help_block(uuid, boolean) from public, anon;
grant execute on function public.student_help_open() to service_role;
grant execute on function public.student_help_send(uuid, text, integer, text, text, text, text, text, boolean, boolean) to service_role;
grant execute on function public.student_help_ticket(uuid) to service_role;
grant execute on function public.student_help_rate(uuid, integer) to service_role;
grant execute on function public.student_help_again(uuid, text) to service_role;
grant execute on function public.student_help_setup() to authenticated;
grant execute on function public.student_help_switch(boolean) to authenticated;
grant execute on function public.student_help_sender(uuid) to authenticated;
grant execute on function public.student_help_remove(uuid[]) to authenticated;
grant execute on function public.student_help_block(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
