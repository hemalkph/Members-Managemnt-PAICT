-- A/L Results: calling list on the progress link
--
-- A switch per batch, off until an A/L editor turns it on, and only working while contact
-- numbers are on. While it is on, whoever holds the progress link can open a student, call
-- them and record what happened. There is no login there, so the caller's name is what they
-- typed; user_id is filled when the browser happens to be signed in. Calls are kept apart
-- from results: nothing here changes al_students. Safe to run twice.

alter table public.al_campaigns add column if not exists progress_calling boolean not null default false;

-- One row per call or opened WhatsApp chat. The browser makes the id, so a repeat send is one row.
create table if not exists public.al_calls (
  id           uuid primary key,
  campaign_id  uuid not null references public.al_campaigns (id) on delete cascade,
  student_id   uuid not null references public.al_students (id) on delete cascade,
  caller       text not null check (char_length(caller) between 2 and 60),
  -- A random id kept in the caller's browser: only that browser can finish or take back the call.
  device       uuid not null,
  user_id      uuid references public.profiles (id) on delete set null,
  kind         text not null check (kind in ('call', 'whatsapp')),
  outcome      text check (outcome in ('answered', 'no_answer', 'busy', 'call_back', 'wrong_number', 'do_not_call')),
  call_back_at timestamptz,
  note         text not null default '' check (char_length(note) <= 500),
  started_at   timestamptz not null default now(),
  saved_at     timestamptz not null default now(),
  finished_at  timestamptz,
  undone_at    timestamptz,
  constraint al_calls_whatsapp_has_no_outcome check (kind = 'call' or outcome is null),
  constraint al_calls_call_back_time check ((outcome is not distinct from 'call_back') = (call_back_at is not null))
);
create index if not exists al_calls_campaign_idx on public.al_calls (campaign_id, saved_at);
create index if not exists al_calls_student_idx on public.al_calls (student_id, started_at);
create index if not exists al_calls_user_idx on public.al_calls (user_id) where user_id is not null;

-- One row per student: who is on them right now, and what they agreed to.
create table if not exists public.al_call_cards (
  student_id     uuid primary key references public.al_students (id) on delete cascade,
  campaign_id    uuid not null references public.al_campaigns (id) on delete cascade,
  held_by        text,
  held_device    uuid,
  held_until     timestamptz,
  -- May we use their name and photo? Null until asked.
  publish_ok     boolean,
  photo_received boolean not null default false,
  details_by     text,
  details_at     timestamptz
);
create index if not exists al_call_cards_campaign_idx on public.al_call_cards (campaign_id);

alter table public.al_calls enable row level security;
alter table public.al_call_cards enable row level security;
revoke all on table public.al_calls, public.al_call_cards from public, anon, authenticated;
-- Read only, for the A/L Results page. Every write goes through the functions below.
grant select on table public.al_calls, public.al_call_cards to authenticated;

drop policy if exists "al_calls: page read" on public.al_calls;
create policy "al_calls: page read" on public.al_calls
  for select to authenticated using ((select public.has_page('al_results')));
drop policy if exists "al_call_cards: page read" on public.al_call_cards;
create policy "al_call_cards: page read" on public.al_call_cards
  for select to authenticated using ((select public.has_page('al_results')));

-- A/L editors only; logged.
create or replace function public.al_progress_calling_set(p_campaign uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_page('al_results', true) then
    raise exception 'You are not allowed to change the progress link.' using errcode = '42501';
  end if;

  update public.al_campaigns c
  set progress_calling = coalesce(p_on, false),
      updated_at = now()
  where c.id = p_campaign;
  if not found then
    raise exception 'That batch no longer exists.' using errcode = 'P0002';
  end if;

  perform public.write_activity('al_campaign.progress_calling', 'al_campaign', p_campaign::text, null,
    case when p_on then 'Turned on calling from the A/L Results progress link'
      else 'Turned off calling from the A/L Results progress link' end,
    jsonb_build_object('campaign_id', p_campaign, 'on', coalesce(p_on, false)));
end;
$$;

revoke execute on function public.al_progress_calling_set(uuid, boolean) from public, anon;
grant execute on function public.al_progress_calling_set(uuid, boolean) to authenticated;

-- The batch this link may call for. Null when the link is old or either switch is off.
create or replace function public.al_call_campaign(p_token uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id from public.al_campaigns c
  where c.progress_token = p_token and c.progress_contacts and c.progress_calling;
$$;

revoke execute on function public.al_call_campaign(uuid) from public, anon, authenticated;

-- Everything the list draws: marks and names, never numbers or notes. Null when calling is off.
create or replace function public.al_calls_board(p_token uuid, p_device uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'now', now(),
    'calls', coalesce((
      select jsonb_agg(jsonb_build_object(
          -- The id goes only to the browser that made the call.
          'id', case when k.device = p_device then k.id end,
          'student', k.student_id, 'kind', k.kind, 'outcome', k.outcome, 'caller', k.caller,
          'started_at', k.started_at, 'call_back_at', k.call_back_at
        ) order by k.started_at, k.id)
      from public.al_calls k
      where k.campaign_id = b.id and k.undone_at is null
    ), '[]'::jsonb),
    'holds', coalesce((
      select jsonb_agg(jsonb_build_object('student', d.student_id, 'by', d.held_by))
      from public.al_call_cards d
      where d.campaign_id = b.id and d.held_until > now() and d.held_device is distinct from p_device
    ), '[]'::jsonb)
  )
  from (select public.al_call_campaign(p_token) as id) b
  where b.id is not null;
$$;

revoke execute on function public.al_calls_board(uuid, uuid) from public;
grant execute on function public.al_calls_board(uuid, uuid) to anon, authenticated;

-- Opens one student: holds them for 10 minutes unless somebody else has them, and returns
-- their numbers, past calls and answers. A browser holds one student at a time.
create or replace function public.al_call_open(p_token uuid, p_device uuid, p_caller text, p_student uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_campaign uuid := public.al_call_campaign(p_token);
  v_caller text := left(trim(coalesce(p_caller, '')), 60);
  v_held_by text;
begin
  if v_campaign is null then
    raise exception 'Calling is turned off for this link.' using errcode = 'P0001';
  end if;
  if char_length(v_caller) < 2 or p_device is null then
    raise exception 'Add your name first.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.al_students s where s.id = p_student and s.campaign_id = v_campaign) then
    raise exception 'That student is not in this batch.' using errcode = 'P0001';
  end if;

  update public.al_call_cards d
  set held_by = null, held_device = null, held_until = null
  where d.campaign_id = v_campaign and d.held_device = p_device and d.student_id <> p_student;

  insert into public.al_call_cards as d (student_id, campaign_id, held_by, held_device, held_until)
  values (p_student, v_campaign, v_caller, p_device, now() + interval '10 minutes')
  on conflict (student_id) do update
  set held_by = excluded.held_by, held_device = excluded.held_device, held_until = excluded.held_until
  where d.held_until is null or d.held_until <= now() or d.held_device = p_device;

  select d.held_by into v_held_by
  from public.al_call_cards d
  where d.student_id = p_student and d.held_device is distinct from p_device and d.held_until > now();

  return (
    select jsonb_build_object(
      'held_by', v_held_by,
      'mobile', coalesce(s.mobile_norm, s.mobile),
      'whatsapp', coalesce(s.whatsapp_norm, s.whatsapp),
      'publish_ok', d.publish_ok,
      'photo_received', d.photo_received,
      'history', coalesce((
        select jsonb_agg(jsonb_build_object(
            'id', case when k.device = p_device then k.id end,
            'kind', k.kind, 'outcome', k.outcome, 'caller', k.caller, 'note', k.note,
            'started_at', k.started_at, 'call_back_at', k.call_back_at
          ) order by k.started_at desc, k.id)
        from public.al_calls k
        where k.student_id = p_student and k.undone_at is null
      ), '[]'::jsonb)
    )
    from public.al_students s
    join public.al_call_cards d on d.student_id = s.id
    where s.id = p_student
  );
end;
$$;

revoke execute on function public.al_call_open(uuid, uuid, text, uuid) from public;
grant execute on function public.al_call_open(uuid, uuid, text, uuid) to anon, authenticated;

-- Lets go of a student without calling them.
create or replace function public.al_call_release(p_token uuid, p_device uuid, p_student uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.al_call_cards d
  set held_by = null, held_device = null, held_until = null
  where d.campaign_id = public.al_call_campaign(p_token) and d.student_id = p_student and d.held_device = p_device;
$$;

revoke execute on function public.al_call_release(uuid, uuid, uuid) from public;
grant execute on function public.al_call_release(uuid, uuid, uuid) to anon, authenticated;

-- Saves one call as the browser knows it now: started, finished or taken back. The whole call is
-- sent each time, so a lost or repeated request can simply be sent again.
create or replace function public.al_call_save(
  p_token        uuid,
  p_device       uuid,
  p_caller       text,
  p_id           uuid,
  p_student      uuid,
  p_kind         text,
  p_age_seconds  integer default 0,
  p_outcome      text default null,
  p_call_back_at timestamptz default null,
  p_note         text default '',
  p_undone       boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_campaign uuid := public.al_call_campaign(p_token);
  v_caller text := left(trim(coalesce(p_caller, '')), 60);
  v_note text := left(trim(coalesce(p_note, '')), 500);
  v_back timestamptz := case when p_outcome = 'call_back' then p_call_back_at end;
  v_old public.al_calls;
begin
  if v_campaign is null then
    raise exception 'Calling is turned off for this link.' using errcode = 'P0001';
  end if;
  if char_length(v_caller) < 2 or p_device is null or p_id is null then
    raise exception 'Add your name first.' using errcode = 'P0001';
  end if;
  if p_outcome = 'call_back' and (p_call_back_at is null
      or p_call_back_at < now() - interval '2 days' or p_call_back_at > now() + interval '90 days') then
    raise exception 'Pick a call back time in the next 90 days.' using errcode = 'P0001';
  end if;

  if not coalesce(p_undone, false) then
    if not exists (select 1 from public.al_students s where s.id = p_student and s.campaign_id = v_campaign) then
      raise exception 'That student is not in this batch.' using errcode = 'P0001';
    end if;
    -- Anyone with the link can write here, so cap how fast.
    if not exists (select 1 from public.al_calls k where k.id = p_id)
       and (select count(*) from public.al_calls k
            where k.campaign_id = v_campaign and k.saved_at > now() - interval '10 minutes') >= 300 then
      raise exception 'Too many calls are being saved right now. Try again in a few minutes.' using errcode = 'P0001';
    end if;

    insert into public.al_calls (id, campaign_id, student_id, caller, device, user_id, kind, started_at)
    values (p_id, v_campaign, p_student, v_caller, p_device,
      (select p.id from public.profiles p where p.id = (select auth.uid())), p_kind,
      -- The age, not the phone's own clock, which can be wrong. A call can wait a day for a connection.
      now() - make_interval(secs => least(greatest(coalesce(p_age_seconds, 0), 0), 86400)))
    on conflict (id) do nothing;
  end if;

  select * into v_old from public.al_calls k where k.id = p_id for update;
  if not found then
    return; -- taken back before it was ever saved
  end if;
  if v_old.device <> p_device or v_old.student_id <> p_student or v_old.campaign_id <> v_campaign then
    raise exception 'Only the person who made this call can change it.' using errcode = 'P0001';
  end if;
  if v_old.undone_at is not null then
    return;
  end if;
  -- Long enough to finish a long talk and write the note after it.
  if v_old.finished_at < now() - interval '2 hours' then
    -- A late repeat of what is already saved is fine; a change is not.
    if not coalesce(p_undone, false) and v_old.outcome is not distinct from p_outcome
       and v_old.call_back_at is not distinct from v_back and v_old.note = v_note then
      return;
    end if;
    raise exception 'This call was saved more than 2 hours ago, so it can''t be changed here.' using errcode = 'P0001';
  end if;

  update public.al_calls k
  set outcome = case when p_undone then k.outcome else p_outcome end,
      call_back_at = case when p_undone then k.call_back_at else v_back end,
      note = case when p_undone then k.note else v_note end,
      finished_at = case when p_outcome is null and k.kind = 'call' then null else coalesce(k.finished_at, now()) end,
      undone_at = case when p_undone then now() end
  where k.id = p_id;

  -- On the phone: keep the student for 10 more minutes.
  update public.al_call_cards d
  set held_until = now() + interval '10 minutes'
  where d.student_id = p_student and d.held_device = p_device;
end;
$$;

revoke execute on function public.al_call_save(uuid, uuid, text, uuid, uuid, text, integer, text, timestamptz, text, boolean) from public;
grant execute on function public.al_call_save(uuid, uuid, text, uuid, uuid, text, integer, text, timestamptz, text, boolean) to anon, authenticated;

-- What the student agreed to, with who asked and when.
create or replace function public.al_call_details(
  p_token uuid, p_device uuid, p_caller text, p_student uuid, p_publish_ok boolean, p_photo_received boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_campaign uuid := public.al_call_campaign(p_token);
  v_caller text := left(trim(coalesce(p_caller, '')), 60);
begin
  if v_campaign is null then
    raise exception 'Calling is turned off for this link.' using errcode = 'P0001';
  end if;
  if char_length(v_caller) < 2 or p_device is null then
    raise exception 'Add your name first.' using errcode = 'P0001';
  end if;
  -- The row exists once the student was opened.
  update public.al_call_cards d
  set publish_ok = p_publish_ok,
      photo_received = coalesce(p_photo_received, false),
      details_by = v_caller,
      details_at = now()
  where d.student_id = p_student and d.campaign_id = v_campaign;
  if not found then
    raise exception 'That student is not in this batch.' using errcode = 'P0001';
  end if;
end;
$$;

revoke execute on function public.al_call_details(uuid, uuid, text, uuid, boolean, boolean) from public;
grant execute on function public.al_call_details(uuid, uuid, text, uuid, boolean, boolean) to anon, authenticated;
