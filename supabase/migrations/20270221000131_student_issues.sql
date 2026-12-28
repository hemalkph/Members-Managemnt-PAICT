-- =============================================================================
-- Student issues (safe to run more than once)
--
-- The page that replaces the "Students Issues" Excel sheet.
--   1. student_issue_members: who works on the page. Only a main admin adds or removes people, from the page itself.
--   2. student_issues: one student and what is wrong. student_issue_entries: everything people did on it.
--      Nobody writes to these tables directly. The functions below are the only way in, and each one checks
--      who is asking. An entry keeps its author, name and time, and only its author can change or remove it.
--      That includes main admins: they see everything and can hand work over, but never rewrite someone's words.
--   3. Taking an issue is one update that only works while nobody has it, so two people never get the same one.
--   4. student_issues_find and student_issue_about read the student records the system already has.
--   5. student_issues_import brings the Excel rows in. It is keyed on the sheet's own issue ID, so running it
--      again adds only what is new and closes what was solved in the sheet since, if nobody touched it here.
--   6. Live updates and who has which issue open (Supabase Realtime).
--
-- Everyone needs the two-step code here, like on the other pages with student phone numbers.
-- Run in the Supabase SQL Editor as one script.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------
create table if not exists public.student_issue_members (
  user_id  uuid primary key references public.profiles (id) on delete cascade,
  -- Whose issues come first in their list. Everybody still sees and can take every kind.
  job      text not null default 'whatsapp' check (job in ('whatsapp', 'lms')),
  added_by uuid references public.profiles (id) on delete set null,
  added_at timestamptz not null default now()
);

create table if not exists public.student_issues (
  id            uuid primary key default gen_random_uuid(),
  no            bigint generated always as identity unique,
  exam_year     integer check (exam_year between 2020 and 2100),
  student_name  text not null check (char_length(btrim(student_name)) between 1 and 160),
  -- Digits with the country code, for example 94771234567. Null when we do not have it.
  phone         text check (phone ~ '^[0-9]{9,15}$'),
  student_no    text check (char_length(student_no) <= 40),
  kind          text not null check (kind in ('tute', 'post', 'payment', 'lms', 'paper', 'other')),
  details       text not null default '' check (char_length(details) <= 1000),
  -- Missing tutes by name. The issue stays open until all of them are sent.
  tutes         text[] not null default '{}' check (cardinality(tutes) <= 20),
  tutes_done    text[] not null default '{}',
  reported_on   date not null default public.colombo_today(),
  waiting_since date not null default public.colombo_today(),
  state         text not null default 'open' check (state in ('open', 'solved')),
  holder        uuid references public.profiles (id) on delete set null,
  held_at       timestamptz,
  later_until   date,
  solved_by     uuid references public.profiles (id) on delete set null,
  -- Null for rows solved in the Excel sheet, which never said when.
  solved_at     timestamptz,
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  removed_at    timestamptz,
  -- The Excel sheet's issue ID, and the row exactly as it was written there.
  sheet_ref     text unique check (char_length(sheet_ref) between 1 and 60),
  sheet         jsonb
);
create index if not exists student_issues_open_idx on public.student_issues (waiting_since) where state = 'open' and removed_at is null;
create index if not exists student_issues_phone_idx on public.student_issues (phone);
create index if not exists student_issues_holder_idx on public.student_issues (holder);
create index if not exists student_issues_created_by_idx on public.student_issues (created_by);
create index if not exists student_issues_solved_by_idx on public.student_issues (solved_by);

create table if not exists public.student_issue_entries (
  id          bigint generated always as identity primary key,
  issue_id    uuid not null references public.student_issues (id) on delete cascade,
  kind        text not null check (kind in ('recorded', 'took', 'passed', 'put_back', 'note', 'later', 'sent', 'solved', 'reopened', 'changed', 'removed')),
  author      uuid references public.profiles (id) on delete set null,
  -- Kept as written, so the history still reads right when an account is gone.
  author_name text not null check (char_length(author_name) between 1 and 200),
  body        text not null default '' check (char_length(body) <= 1000),
  tutes       text[] not null default '{}',
  waybill     text check (char_length(waybill) <= 40),
  to_user     uuid references public.profiles (id) on delete set null,
  to_name     text,
  until       date,
  -- Null only for rows solved in the Excel sheet.
  at          timestamptz default now(),
  edited_at   timestamptz,
  removed_at  timestamptz,
  from_sheet  boolean not null default false,
  -- How the issue stood before, so the author can undo.
  was         jsonb,
  -- Stops a note being saved twice when the connection drops.
  request_id  uuid unique,
  check (at is not null or from_sheet)
);
create index if not exists student_issue_entries_issue_idx on public.student_issue_entries (issue_id, id);
create index if not exists student_issue_entries_at_idx on public.student_issue_entries (at desc) where removed_at is null;
create index if not exists student_issue_entries_author_idx on public.student_issue_entries (author, at desc);
create index if not exists student_issue_entries_to_user_idx on public.student_issue_entries (to_user);

-- -----------------------------------------------------------------------------
-- 2. Who is asking
-- -----------------------------------------------------------------------------
-- 'owner' for main admins, 'member' for people on the list, null for everyone else.
create or replace function public.student_issues_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when coalesce((select auth.jwt() ->> 'aal'), '') <> 'aal2' then null
    when p.is_admin and p.is_main_admin then 'owner'
    when exists (select 1 from public.student_issue_members m where m.user_id = p.id) then 'member'
  end
  from public.profiles p
  where p.id = (select auth.uid()) and p.is_active;
$$;

-- For the menu: on the list, whether or not the two-step code was entered yet (the page asks for it).
create or replace function public.student_issues_listed()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.student_issue_members m
    join public.profiles p on p.id = m.user_id
    where m.user_id = (select auth.uid()) and p.is_active
  );
$$;

-- Internal: can this person be given an issue right now?
create or replace function public.student_issues_on_team(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = p_user
      and p.is_active
      and ((p.is_admin and p.is_main_admin) or exists (select 1 from public.student_issue_members m where m.user_id = p.id))
  );
$$;

-- Internal: the role, or a clear refusal.
create or replace function public.student_issues_need(p_owner boolean default false)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r text := public.student_issues_role();
begin
  if r is null or (p_owner and r <> 'owner') then
    raise exception 'You are not allowed to do this on Student issues.' using errcode = '42501';
  end if;
  return r;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Reading: the team sees every issue and entry, and writes nothing directly
-- -----------------------------------------------------------------------------
alter table public.student_issue_members enable row level security;
alter table public.student_issues enable row level security;
alter table public.student_issue_entries enable row level security;
revoke all on table public.student_issue_members, public.student_issues, public.student_issue_entries from public, anon, authenticated;
grant select on table public.student_issues, public.student_issue_entries to authenticated;

drop policy if exists "student_issues: team reads" on public.student_issues;
create policy "student_issues: team reads" on public.student_issues
  for select to authenticated
  using ((select public.student_issues_role()) is not null);

drop policy if exists "student_issue_entries: team reads" on public.student_issue_entries;
create policy "student_issue_entries: team reads" on public.student_issue_entries
  for select to authenticated
  using ((select public.student_issues_role()) is not null);

-- -----------------------------------------------------------------------------
-- 4. Internal helpers
-- -----------------------------------------------------------------------------
create or replace function public.student_issue_was(i public.student_issues)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object('state', i.state, 'holder', i.holder, 'held_at', i.held_at, 'later_until', i.later_until,
    'tutes_done', to_jsonb(i.tutes_done), 'solved_by', i.solved_by, 'solved_at', i.solved_at,
    'waiting_since', i.waiting_since, 'removed_at', i.removed_at);
$$;

create or replace function public.student_issue_log(
  p_issue uuid,
  p_kind text,
  p_was jsonb,
  p_body text default '',
  p_tutes text[] default '{}',
  p_waybill text default null,
  p_to uuid default null,
  p_until date default null,
  p_request uuid default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.student_issue_entries
    (issue_id, kind, author, author_name, body, tutes, waybill, to_user, to_name, until, was, request_id)
  values (p_issue, p_kind, (select auth.uid()), left(coalesce(public.profile_name((select auth.uid())), 'Someone'), 200),
    btrim(coalesce(p_body, '')), coalesce(p_tutes, '{}'), nullif(btrim(coalesce(p_waybill, '')), ''),
    p_to, public.profile_name(p_to), p_until, p_was, p_request)
  on conflict (request_id) do nothing;
$$;

-- "Networking", " networking " and "NETWORKING" are one tute.
create or replace function public.student_issue_tutes(p_tutes text[])
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(t.name order by t.first), '{}')
  from (
    select (array_agg(btrim(x.name) order by x.ord))[1] as name, min(x.ord) as first
    from unnest(coalesce(p_tutes, '{}')) with ordinality as x(name, ord)
    where btrim(x.name) <> ''
    group by lower(btrim(x.name))
  ) t;
$$;

create or replace function public.student_issue_tell(p_to uuid, p_issue public.student_issues)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_to is null or p_to = (select auth.uid()) then
    return;
  end if;
  perform public.notify(p_to, 'issue.passed',
    coalesce(public.profile_name((select auth.uid())), 'Someone') || ' gave you a student issue',
    p_issue.student_name || case when p_issue.details <> '' then ', ' || p_issue.details
                                 when cardinality(p_issue.tutes) > 0 then ', ' || array_to_string(p_issue.tutes, ', ') else '' end,
    '/admin/issues?open=' || p_issue.id, null);
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Working on issues
-- -----------------------------------------------------------------------------
-- The page makes the id, so sending the same issue twice saves it once.
create or replace function public.student_issue_add(
  p_id uuid,
  p_name text,
  p_phone text,
  p_student_no text,
  p_year integer,
  p_kind text,
  p_details text,
  p_tutes text[],
  p_for uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  i public.student_issues;
begin
  perform public.student_issues_need();
  if p_for is not null and not public.student_issues_on_team(p_for) then
    raise exception 'This person is not on Student issues any more.' using errcode = '22023';
  end if;
  insert into public.student_issues
    (id, exam_year, student_name, phone, student_no, kind, details, tutes, holder, held_at, created_by)
  values (p_id, p_year, btrim(p_name), nullif(p_phone, ''), nullif(btrim(coalesce(p_student_no, '')), ''), p_kind,
    btrim(coalesce(p_details, '')), public.student_issue_tutes(p_tutes), p_for, case when p_for is not null then now() end, me)
  on conflict (id) do nothing
  returning * into i;
  if i.id is null then
    if not exists (select 1 from public.student_issues x where x.id = p_id and x.created_by = me) then
      raise exception 'This issue could not be saved. Please try again.' using errcode = '22023';
    end if;
    return p_id;
  end if;
  perform public.student_issue_log(i.id, 'recorded', public.student_issue_was(i), '', '{}', null, p_for);
  perform public.student_issue_tell(p_for, i);
  return i.id;
end;
$$;

-- Take a waiting issue. Returns who has it now: me, or the person who was a moment faster.
create or replace function public.student_issue_take(p_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  i public.student_issues;
begin
  perform public.student_issues_need();
  select * into i from public.student_issues where id = p_id and removed_at is null for update;
  if i.id is null then
    raise exception 'This issue is not there any more.' using errcode = '22023';
  end if;
  if i.state = 'solved' or (i.holder is not null and i.holder <> me and public.student_issues_on_team(i.holder)) then
    return coalesce(i.holder, i.solved_by);
  end if;
  if i.holder is distinct from me then
    update public.student_issues
      set holder = me, held_at = now(), later_until = null, updated_at = now()
      where id = p_id;
    perform public.student_issue_log(p_id, 'took', public.student_issue_was(i));
  end if;
  return me;
end;
$$;

-- Give an issue to someone, or put it back for anyone (p_to null). Waiting ones can be given by anybody,
-- a held one only by the person who has it or a main admin.
create or replace function public.student_issue_pass(p_id uuid, p_to uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  r text := public.student_issues_need();
  i public.student_issues;
  was jsonb;
begin
  select * into i from public.student_issues where id = p_id and removed_at is null for update;
  if i.id is null or i.state <> 'open' then
    raise exception 'This issue is already solved.' using errcode = '22023';
  end if;
  if i.holder is not null and i.holder <> me and r <> 'owner' and public.student_issues_on_team(i.holder) then
    raise exception '% has this issue, so only they can pass it on.', public.profile_name(i.holder) using errcode = '42501';
  end if;
  if p_to is not null and not public.student_issues_on_team(p_to) then
    raise exception 'This person is not on Student issues any more.' using errcode = '22023';
  end if;
  if i.holder is not distinct from p_to then
    return;
  end if;
  was := public.student_issue_was(i);
  update public.student_issues
    set holder = p_to, held_at = case when p_to is not null then now() end, later_until = null, updated_at = now()
    where id = p_id
    returning * into i;
  if p_to is null then
    perform public.student_issue_log(p_id, 'put_back', was);
  elsif p_to = me then
    perform public.student_issue_log(p_id, 'took', was);
  else
    perform public.student_issue_log(p_id, 'passed', was, '', '{}', null, p_to);
    perform public.student_issue_tell(p_to, i);
  end if;
end;
$$;

-- A note is a person's own line. Anybody on the team can write one on any issue.
create or replace function public.student_issue_note(p_id uuid, p_body text, p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.student_issues_need();
  if btrim(coalesce(p_body, '')) = '' then
    raise exception 'Write something first.' using errcode = '22023';
  end if;
  update public.student_issues set updated_at = now() where id = p_id and removed_at is null;
  if not found then
    raise exception 'This issue is not there any more.' using errcode = '22023';
  end if;
  perform public.student_issue_log(p_id, 'note', null, p_body, '{}', null, null, null, p_request);
end;
$$;

-- Change the words of my own note or answer. An empty text removes a note.
create or replace function public.student_issue_entry_edit(p_entry bigint, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.student_issue_entries;
begin
  perform public.student_issues_need();
  select * into e from public.student_issue_entries where id = p_entry and removed_at is null for update;
  if e.id is null or e.author is distinct from (select auth.uid()) or e.from_sheet
     or e.kind not in ('note', 'later', 'sent', 'solved', 'reopened') then
    raise exception 'Only the person who wrote this can change it.' using errcode = '42501';
  end if;
  if btrim(coalesce(p_body, '')) = '' and e.kind = 'note' then
    update public.student_issue_entries set removed_at = now() where id = p_entry;
  else
    update public.student_issue_entries set body = btrim(coalesce(p_body, '')), edited_at = now() where id = p_entry;
  end if;
  update public.student_issues set updated_at = now() where id = e.issue_id;
end;
$$;

-- Not now: bring my issue back on a day. A null day brings it back at once.
create or replace function public.student_issue_later(p_id uuid, p_until date, p_body text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  i public.student_issues;
begin
  perform public.student_issues_need();
  if p_until is not null and (p_until <= public.colombo_today() or p_until > public.colombo_today() + 60) then
    raise exception 'Choose a day in the next two months.' using errcode = '22023';
  end if;
  select * into i from public.student_issues where id = p_id and removed_at is null for update;
  if i.id is null or i.state <> 'open' then
    raise exception 'This issue is already solved.' using errcode = '22023';
  end if;
  if i.holder is not null and i.holder <> me and public.student_issues_on_team(i.holder) then
    raise exception '% has this issue.', public.profile_name(i.holder) using errcode = '42501';
  end if;
  update public.student_issues
    set later_until = p_until, holder = me, held_at = case when i.holder = me then i.held_at else now() end, updated_at = now()
    where id = p_id;
  if p_until is not null then
    perform public.student_issue_log(p_id, 'later', public.student_issue_was(i), p_body, '{}', null, null, p_until);
  end if;
end;
$$;

-- Solve one issue, or several with the same problem at once. For missing tutes, p_tutes says what was sent
-- (null means everything): an issue that still waits for another tute stays open.
-- Issues someone else has are left alone and reported back, never overwritten.
create or replace function public.student_issue_solve(
  p_ids uuid[],
  p_tutes text[] default null,
  p_body text default '',
  p_waybill text default null
)
returns table (id uuid, outcome text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  i public.student_issues;
  sent text[];
  done text[];
begin
  perform public.student_issues_need();
  if coalesce(cardinality(p_ids), 0) = 0 or cardinality(p_ids) > 200 then
    raise exception 'Choose between 1 and 200 issues.' using errcode = '22023';
  end if;
  for i in
    select x.* from public.student_issues x where x.id = any (p_ids) and x.removed_at is null order by x.id for update
  loop
    id := i.id;
    if i.state = 'solved' then
      outcome := 'already';
    elsif i.holder is not null and i.holder <> me and public.student_issues_on_team(i.holder) then
      outcome := 'taken';
    else
      select coalesce(array_agg(t order by ord), '{}') into sent
        from unnest(i.tutes) with ordinality as x(t, ord)
        where not (t = any (i.tutes_done))
          and (p_tutes is null or lower(t) in (select lower(btrim(p)) from unnest(p_tutes) p));
      done := i.tutes_done || sent;
      if cardinality(i.tutes) > 0 and cardinality(sent) = 0 and p_tutes is not null then
        outcome := 'nothing';
      elsif p_tutes is not null and cardinality(done) < cardinality(i.tutes) then
        update public.student_issues x set tutes_done = done, updated_at = now() where x.id = i.id;
        perform public.student_issue_log(i.id, 'sent', public.student_issue_was(i), p_body, sent, p_waybill);
        outcome := 'part';
      else
        update public.student_issues x
          set state = 'solved', tutes_done = done, holder = me, later_until = null, solved_by = me, solved_at = now(), updated_at = now()
          where x.id = i.id;
        perform public.student_issue_log(i.id, 'solved', public.student_issue_was(i), p_body, sent, p_waybill);
        outcome := 'solved';
      end if;
    end if;
    return next;
  end loop;
end;
$$;

-- The student came back. It waits for anyone again, and the first answer stays in the history.
create or replace function public.student_issue_reopen(p_id uuid, p_body text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  i public.student_issues;
begin
  perform public.student_issues_need();
  select * into i from public.student_issues where id = p_id and removed_at is null for update;
  if i.id is null then
    raise exception 'This issue is not there any more.' using errcode = '22023';
  end if;
  if i.state = 'open' then
    return;
  end if;
  if btrim(coalesce(p_body, '')) = '' then
    raise exception 'Write what is still wrong.' using errcode = '22023';
  end if;
  update public.student_issues
    set state = 'open', holder = null, held_at = null, later_until = null, tutes_done = '{}', solved_by = null, solved_at = null,
        waiting_since = public.colombo_today(), updated_at = now()
    where id = p_id;
  perform public.student_issue_log(p_id, 'reopened', public.student_issue_was(i), p_body);
end;
$$;

-- Correct an issue I recorded. Rows from the Excel sheet have no recorder here, so a main admin can correct those.
create or replace function public.student_issue_edit(
  p_id uuid,
  p_name text,
  p_phone text,
  p_year integer,
  p_kind text,
  p_details text,
  p_tutes text[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r text := public.student_issues_need();
  i public.student_issues;
  names text[] := public.student_issue_tutes(p_tutes);
begin
  select * into i from public.student_issues where id = p_id and removed_at is null for update;
  if i.id is null then
    raise exception 'This issue is not there any more.' using errcode = '22023';
  end if;
  if not (i.created_by is not distinct from (select auth.uid()) or (i.created_by is null and r = 'owner')) then
    raise exception 'Only the person who recorded this can change it. You can add a note.' using errcode = '42501';
  end if;
  if i.state <> 'open' then
    raise exception 'This issue is already solved.' using errcode = '22023';
  end if;
  update public.student_issues
    set student_name = btrim(p_name), phone = nullif(p_phone, ''), exam_year = p_year, kind = p_kind,
        details = btrim(coalesce(p_details, '')), tutes = names,
        tutes_done = array(select t from unnest(i.tutes_done) t where t = any (names)), updated_at = now()
    where id = p_id;
  perform public.student_issue_log(p_id, 'changed', null);
end;
$$;

-- Remove an issue recorded by mistake: my own, while nobody else has worked on it, or any as a main admin.
-- Nothing is deleted, so it can be brought back.
create or replace function public.student_issue_remove(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  r text := public.student_issues_need();
  i public.student_issues;
begin
  select * into i from public.student_issues where id = p_id and removed_at is null for update;
  if i.id is null then
    return;
  end if;
  if r <> 'owner' and (
    i.created_by is distinct from me
    or exists (select 1 from public.student_issue_entries e
               where e.issue_id = p_id and e.removed_at is null and e.author is distinct from me)
  ) then
    raise exception 'Somebody else worked on this issue, so it stays.' using errcode = '42501';
  end if;
  update public.student_issues set removed_at = now(), updated_at = now() where id = p_id;
  perform public.student_issue_log(p_id, 'removed', public.student_issue_was(i));
end;
$$;

-- Take back what I just did: only my own last step, within ten minutes, and only while nobody did anything after it.
-- Returns how many issues went back.
create or replace function public.student_issues_undo(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  issue uuid;
  e public.student_issue_entries;
  n integer := 0;
begin
  perform public.student_issues_need();
  for issue in select x.id from public.student_issues x where x.id = any (p_ids) order by x.id for update loop
    select * into e from public.student_issue_entries x
      where x.issue_id = issue and x.removed_at is null order by x.id desc limit 1;
    if e.id is null or e.author is distinct from me or e.was is null or e.at < now() - interval '10 minutes' then
      continue;
    end if;
    update public.student_issue_entries set removed_at = now() where id = e.id;
    if e.kind = 'recorded' then
      update public.student_issues set removed_at = now(), updated_at = now() where id = issue;
    else
      update public.student_issues x
        set state = e.was ->> 'state',
            holder = (select p.id from public.profiles p where p.id = (e.was ->> 'holder')::uuid),
            held_at = (e.was ->> 'held_at')::timestamptz,
            later_until = (e.was ->> 'later_until')::date,
            tutes_done = array(select jsonb_array_elements_text(e.was -> 'tutes_done')),
            solved_by = (select p.id from public.profiles p where p.id = (e.was ->> 'solved_by')::uuid),
            solved_at = (e.was ->> 'solved_at')::timestamptz,
            waiting_since = (e.was ->> 'waiting_since')::date,
            removed_at = (e.was ->> 'removed_at')::timestamptz,
            updated_at = now()
        where x.id = issue;
    end if;
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. The team, from the page itself (main admins only)
-- -----------------------------------------------------------------------------
-- Everything around the issues that the page needs: who I am, the team and what they solved, tute names to pick.
create or replace function public.student_issues_setup()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r text := public.student_issues_need();
  week timestamptz := (public.colombo_today() - 6)::timestamp at time zone 'Asia/Colombo';
begin
  return jsonb_build_object(
    'role', r,
    'team', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', public.profile_name(p.id), 'job', m.job, 'owner', p.is_admin and p.is_main_admin,
        'solved_week', (select count(*) from public.student_issue_entries e
                        where e.author = p.id and e.kind = 'solved' and e.removed_at is null and e.at >= week)
      ) order by (p.is_admin and p.is_main_admin), public.profile_name(p.id)), '[]')
      from public.profiles p
      left join public.student_issue_members m on m.user_id = p.id
      where p.is_active and (m.user_id is not null or (p.is_admin and p.is_main_admin))
    ),
    'tutes', (select coalesce(jsonb_agg(t.name order by t.name), '[]') from public.class_tutes t where t.is_active)
  );
end;
$$;

create or replace function public.student_issues_candidates()
returns table (id uuid, full_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.student_issues_need(true);
  return query
    select p.id, public.profile_name(p.id)
    from public.profiles p
    where p.is_active
      and not (p.is_admin and p.is_main_admin)
      and not exists (select 1 from public.student_issue_members m where m.user_id = p.id)
    order by 2;
end;
$$;

-- Add someone, or change which issues come first for them.
create or replace function public.student_issues_member_save(p_user uuid, p_job text default 'whatsapp')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  is_new boolean;
begin
  perform public.student_issues_need(true);
  if not exists (select 1 from public.profiles p where p.id = p_user and p.is_active and not (p.is_admin and p.is_main_admin)) then
    raise exception 'Only active members can be added.' using errcode = '22023';
  end if;
  is_new := not exists (select 1 from public.student_issue_members m where m.user_id = p_user);
  insert into public.student_issue_members (user_id, job, added_by)
  values (p_user, p_job, (select auth.uid()))
  on conflict (user_id) do update set job = excluded.job;
  if is_new then
    perform public.write_activity('student_issue.member_added', 'student_issues', p_user::text, p_user,
      left('Added ' || coalesce(public.profile_name(p_user), 'a member') || ' to Student issues', 500));
  end if;
end;
$$;

-- Their open issues wait for anyone again. Everything they did stays under their name. Returns how many went back.
create or replace function public.student_issues_member_remove(p_user uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  issue uuid;
  n integer := 0;
begin
  perform public.student_issues_need(true);
  delete from public.student_issue_members m where m.user_id = p_user;
  if not found then
    return 0;
  end if;
  for issue in
    select x.id from public.student_issues x where x.holder = p_user and x.state = 'open' and x.removed_at is null order by x.id for update
  loop
    update public.student_issues x set holder = null, held_at = null, later_until = null, updated_at = now() where x.id = issue;
    perform public.student_issue_log(issue, 'put_back', null);
    n := n + 1;
  end loop;
  perform public.write_activity('student_issue.member_removed', 'student_issues', p_user::text, p_user,
    left('Removed ' || coalesce(public.profile_name(p_user), 'a member') || ' from Student issues', 500),
    jsonb_build_object('returned', n));
  return n;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. The student records we already have
-- -----------------------------------------------------------------------------
-- Search by name or number: known students first, and issues that match, open or solved.
create or replace function public.student_issues_find(p_q text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  q text := lower(btrim(regexp_replace(coalesce(p_q, ''), '\s+', ' ', 'g')));
  digits text := regexp_replace(q, '\D', '', 'g');
  by_number boolean;
  tail text;
  words text[];
begin
  perform public.student_issues_need();
  by_number := q ~ '^[0-9 +()-]+$' and length(digits) >= 4;
  if not by_number and length(q) < 2 then
    return jsonb_build_object('students', '[]'::jsonb, 'issues', '[]'::jsonb);
  end if;
  -- 0771234567, 94771234567 and 771234567 are one number.
  tail := case when length(digits) > 9 then right(digits, 9) else regexp_replace(digits, '^(94|0)', '') end;
  select array_agg('%' || replace(replace(replace(w, '\', '\\'), '%', '\%'), '_', '\_') || '%') into words
    from unnest(string_to_array(q, ' ')) w;

  return (
    with src as (
      select f.full_name as name, coalesce(f.whatsapp_norm, f.mobile_norm) as phone, null::text as no,
             substring(b.name from '20\d\d')::integer as year, c.name as place, 1 as rank, f.month as seen
        from public.fee_month_students f
        join public.fee_classes c on c.id = f.class_id
        join public.batches b on b.id = c.batch_id
      union all
      select p.full_name, coalesce(p.phone1, p.whatsapp), null, substring(b.name from '20\d\d')::integer, 'Speed Post', 2, r.month
        from public.post_parcels p
        join public.post_rounds r on r.id = p.round_id
        join public.batches b on b.id = r.batch_id
      union all
      select a.full_name, coalesce(a.whatsapp_norm, a.mobile_norm), null, c.exam_year, 'A/L Results', 3, null
        from public.al_students a
        join public.al_campaigns c on c.id = a.campaign_id
      union all
      select m.full_name, null, m.student_no, m.exam_year, 'Student details', 4, null from public.mark_students m
      union all
      select i.student_name, i.phone, i.student_no, i.exam_year, 'Earlier issue', 5, i.reported_on
        from public.student_issues i where i.removed_at is null
    ),
    hit as (
      select btrim(regexp_replace(s.name, '\s+', ' ', 'g')) as name, nullif(right(regexp_replace(coalesce(s.phone, ''), '\D', '', 'g'), 9), '') as p9,
             s.no, s.year, s.place, s.rank, s.seen
        from src s
        where case when by_number
          then right(regexp_replace(coalesce(s.phone, ''), '\D', '', 'g'), 9) like '%' || tail || '%' or s.no = digits
          else lower(s.name) like all (words) end
    ),
    people as (
      select (array_agg(h.name order by h.rank, h.seen desc nulls last))[1] as name, h.p9,
             (array_agg(h.year order by h.rank, h.seen desc nulls last) filter (where h.year is not null))[1] as year,
             (array_agg(h.no order by h.rank) filter (where h.no is not null))[1] as no,
             array_agg(distinct h.place) as places, min(h.rank) as rank
        from hit h
        group by h.p9, case when h.p9 is null then lower(h.name) || coalesce(h.year::text, '') else split_part(lower(h.name), ' ', 1) end
    ),
    best as (
      select p.name, p.p9, p.year, p.places,
             coalesce(p.no, (select max(m.student_no) from public.mark_students m
                             where lower(m.full_name) = lower(p.name) and m.exam_year = p.year having count(*) = 1)) as no
        from people p
        -- The same student without a number adds nothing to the one with it.
        where p.p9 is not null
           or not exists (select 1 from people o where o.p9 is not null and lower(o.name) = lower(p.name) and o.year is not distinct from p.year)
        order by (lower(p.name) like replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%') desc, p.rank, p.name
        limit 6
    )
    select jsonb_build_object(
      'students', (select coalesce(jsonb_agg(jsonb_build_object('name', b.name,
          'phone', case when length(b.p9) = 9 then '94' || b.p9 end, 'student_no', b.no, 'year', b.year, 'places', to_jsonb(b.places))), '[]') from best b),
      'issues', (select coalesce(jsonb_agg(to_jsonb(x) - 'sheet'), '[]') from (
          select i.* from public.student_issues i
          where i.removed_at is null
            and case when by_number then right(i.phone, 9) like '%' || tail || '%' or i.no::text = digits else lower(i.student_name) like all (words) end
          order by (i.state = 'open') desc, i.reported_on desc, i.no desc limit 8) x)
    )
  );
end;
$$;

-- What we know about the student of an issue: months paid, parcels and what was in them, tutes given in class, other issues.
-- Never amounts, addresses or emails.
create or replace function public.student_issue_about(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  p9 text;
begin
  perform public.student_issues_need();
  select right(i.phone, 9) into p9 from public.student_issues i where i.id = p_id;
  if p9 is null then
    return jsonb_build_object('paid', '[]'::jsonb, 'parcels', '[]'::jsonb, 'given', '[]'::jsonb, 'others', '[]'::jsonb);
  end if;
  return (
    with fees as (
      select f.class_id, f.month, f.student_key, c.name
        from public.fee_month_students f
        join public.fee_classes c on c.id = f.class_id
        where right(f.whatsapp_norm, 9) = p9 or right(f.mobile_norm, 9) = p9
    ),
    posted as (
      select p.id, r.month, p.status, p.tracking_no, r.handed_over_at
        from public.post_parcels p
        join public.post_rounds r on r.id = p.round_id
        where p.status <> 'void'
          and p9 in (right(regexp_replace(coalesce(p.phone1, ''), '\D', '', 'g'), 9),
                     right(regexp_replace(coalesce(p.phone2, ''), '\D', '', 'g'), 9),
                     right(regexp_replace(coalesce(p.whatsapp, ''), '\D', '', 'g'), 9))
        order by r.month desc, r.created_at desc
        limit 4
    )
    select jsonb_build_object(
      'paid', (select coalesce(jsonb_agg(jsonb_build_object('class', x.name, 'months', x.months) order by x.name), '[]')
               from (select f.name, jsonb_agg(distinct f.month) as months from fees f group by f.name) x),
      'parcels', (select coalesce(jsonb_agg(jsonb_build_object('month', p.month, 'status', p.status, 'tracking', p.tracking_no,
                    'handed_over_at', p.handed_over_at,
                    'tutes', (select coalesce(jsonb_agg(distinct t.name), '[]') from public.post_parcel_items it
                              join public.class_tutes t on t.id = it.tute_id where it.parcel_id = p.id)) order by p.month desc), '[]') from posted p),
      'given', (select coalesce(jsonb_agg(distinct jsonb_build_object('tute', t.name, 'owed', s.owed, 'on', (s.given_at at time zone 'Asia/Colombo')::date)), '[]')
                from fees f
                join public.tute_slip_items s on s.class_id = f.class_id and s.month = f.month and s.student_key = f.student_key and s.taken_back_at is null
                join public.class_tutes t on t.id = s.tute_id),
      'others', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'kind', o.kind, 'details', o.details, 'tutes', o.tutes,
                    'state', o.state, 'reported_on', o.reported_on) order by o.reported_on desc), '[]')
                 from public.student_issues o where right(o.phone, 9) = p9 and o.id <> p_id and o.removed_at is null)
    )
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. The Excel sheet
-- -----------------------------------------------------------------------------
-- p_people matches the names written in the sheet to people on the team: {"Name": "their id"}.
-- Every row keeps its original cells in student_issues.sheet.
create or replace function public.student_issues_import(p_rows jsonb, p_people jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  i public.student_issues;
  who uuid;
  added integer := 0;
  updated integer := 0;
  same integer := 0;
begin
  perform public.student_issues_need(true);
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 5000 then
    raise exception 'This sheet could not be read.' using errcode = '22023';
  end if;
  for r in
    select * from jsonb_to_recordset(p_rows) as x(ref text, year integer, name text, phone text, kind text, details text,
      tutes text[], reported_on date, solved boolean, person text, waybill text, sheet jsonb)
  loop
    who := nullif(p_people ->> coalesce(r.person, ''), '')::uuid;
    if who is not null and not public.student_issues_on_team(who) then
      who := null;
    end if;
    i := null;
    insert into public.student_issues
      (exam_year, student_name, phone, kind, details, tutes, tutes_done, reported_on, waiting_since, state, holder, solved_by, sheet_ref, sheet)
    values (r.year, btrim(r.name), nullif(r.phone, ''), r.kind, btrim(coalesce(r.details, '')), public.student_issue_tutes(r.tutes),
      case when r.solved then public.student_issue_tutes(r.tutes) else '{}' end, r.reported_on, r.reported_on,
      case when r.solved then 'solved' else 'open' end, who, case when r.solved then who end, r.ref, r.sheet)
    on conflict (sheet_ref) do nothing
    returning * into i;

    if i.id is not null then
      insert into public.student_issue_entries (issue_id, kind, author_name, at, from_sheet)
        values (i.id, 'recorded', 'Excel sheet', r.reported_on::timestamp at time zone 'Asia/Colombo', true);
      added := added + 1;
    else
      select * into i from public.student_issues where sheet_ref = r.ref for update;
      -- Touched here means the page is the truth now, whatever the sheet says.
      if i.state <> 'open' or i.removed_at is not null
         or exists (select 1 from public.student_issue_entries e where e.issue_id = i.id and not e.from_sheet and e.removed_at is null)
         or not (r.solved or (i.holder is null and who is not null)) then
        same := same + 1;
        continue;
      end if;
      update public.student_issues x
        set state = case when r.solved then 'solved' else 'open' end, holder = coalesce(who, x.holder),
            solved_by = case when r.solved then who end, tutes_done = case when r.solved then x.tutes else x.tutes_done end,
            sheet = r.sheet, updated_at = now()
        where x.id = i.id;
      updated := updated + 1;
    end if;
    if r.solved then
      insert into public.student_issue_entries (issue_id, kind, author, author_name, at, from_sheet, waybill)
        values (i.id, 'solved', who, coalesce(nullif(btrim(r.person), ''), 'Excel sheet'), null, true, nullif(btrim(coalesce(r.waybill, '')), ''));
    end if;
  end loop;
  if added + updated > 0 then
    perform public.write_activity('student_issue.imported', 'student_issues', 'excel', null,
      format('Brought %s student issues in from the Excel sheet', added), jsonb_build_object('added', added, 'updated', updated));
  end if;
  return jsonb_build_object('added', added, 'updated', updated, 'same', same);
end;
$$;

-- -----------------------------------------------------------------------------
-- 9. Live updates and who has which issue open (Supabase Realtime)
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'student_issues'
     ) then
    alter publication supabase_realtime add table public.student_issues;
  end if;
end;
$$;

create or replace function public.student_issues_topic_ok(p_topic text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_topic = 'student-issues' and public.student_issues_role() is not null;
$$;

do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'realtime' and tablename = 'messages') then
    execute 'drop policy if exists "student-issues channel: read" on realtime.messages';
    execute 'create policy "student-issues channel: read" on realtime.messages for select to authenticated '
            'using ((select public.student_issues_topic_ok(realtime.topic())))';
    execute 'drop policy if exists "student-issues channel: send" on realtime.messages';
    execute 'create policy "student-issues channel: send" on realtime.messages for insert to authenticated '
            'with check ((select public.student_issues_topic_ok(realtime.topic())))';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 10. Who can call what
-- -----------------------------------------------------------------------------
revoke all on function public.student_issues_on_team(uuid) from public, anon, authenticated;
revoke all on function public.student_issues_need(boolean) from public, anon, authenticated;
revoke all on function public.student_issue_was(public.student_issues) from public, anon, authenticated;
revoke all on function public.student_issue_log(uuid, text, jsonb, text, text[], text, uuid, date, uuid) from public, anon, authenticated;
revoke all on function public.student_issue_tutes(text[]) from public, anon, authenticated;
revoke all on function public.student_issue_tell(uuid, public.student_issues) from public, anon, authenticated;

revoke all on function public.student_issues_role() from public, anon;
revoke all on function public.student_issues_listed() from public, anon;
revoke all on function public.student_issues_topic_ok(text) from public, anon;
revoke all on function public.student_issue_add(uuid, text, text, text, integer, text, text, text[], uuid) from public, anon;
revoke all on function public.student_issue_take(uuid) from public, anon;
revoke all on function public.student_issue_pass(uuid, uuid) from public, anon;
revoke all on function public.student_issue_note(uuid, text, uuid) from public, anon;
revoke all on function public.student_issue_entry_edit(bigint, text) from public, anon;
revoke all on function public.student_issue_later(uuid, date, text) from public, anon;
revoke all on function public.student_issue_solve(uuid[], text[], text, text) from public, anon;
revoke all on function public.student_issue_reopen(uuid, text) from public, anon;
revoke all on function public.student_issue_edit(uuid, text, text, integer, text, text, text[]) from public, anon;
revoke all on function public.student_issue_remove(uuid) from public, anon;
revoke all on function public.student_issues_undo(uuid[]) from public, anon;
revoke all on function public.student_issues_setup() from public, anon;
revoke all on function public.student_issues_candidates() from public, anon;
revoke all on function public.student_issues_member_save(uuid, text) from public, anon;
revoke all on function public.student_issues_member_remove(uuid) from public, anon;
revoke all on function public.student_issues_find(text) from public, anon;
revoke all on function public.student_issue_about(uuid) from public, anon;
revoke all on function public.student_issues_import(jsonb, jsonb) from public, anon;

grant execute on function public.student_issues_role() to authenticated;
grant execute on function public.student_issues_listed() to authenticated;
grant execute on function public.student_issues_topic_ok(text) to authenticated;
grant execute on function public.student_issue_add(uuid, text, text, text, integer, text, text, text[], uuid) to authenticated;
grant execute on function public.student_issue_take(uuid) to authenticated;
grant execute on function public.student_issue_pass(uuid, uuid) to authenticated;
grant execute on function public.student_issue_note(uuid, text, uuid) to authenticated;
grant execute on function public.student_issue_entry_edit(bigint, text) to authenticated;
grant execute on function public.student_issue_later(uuid, date, text) to authenticated;
grant execute on function public.student_issue_solve(uuid[], text[], text, text) to authenticated;
grant execute on function public.student_issue_reopen(uuid, text) to authenticated;
grant execute on function public.student_issue_edit(uuid, text, text, integer, text, text, text[]) to authenticated;
grant execute on function public.student_issue_remove(uuid) to authenticated;
grant execute on function public.student_issues_undo(uuid[]) to authenticated;
grant execute on function public.student_issues_setup() to authenticated;
grant execute on function public.student_issues_candidates() to authenticated;
grant execute on function public.student_issues_member_save(uuid, text) to authenticated;
grant execute on function public.student_issues_member_remove(uuid) to authenticated;
grant execute on function public.student_issues_find(text) to authenticated;
grant execute on function public.student_issue_about(uuid) to authenticated;
grant execute on function public.student_issues_import(jsonb, jsonb) to authenticated;

notify pgrst, 'reload schema';
