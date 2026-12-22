-- A/L Results: the calling list inside the page, for people who are signed in
--
-- The calling functions from migration 122 take the progress link's token. A signed-in A/L
-- editor can now pass the batch's own id instead, so the same list works inside A/L Results,
-- whether or not the link and its switches are on. People who can only view the page get the
-- list but can't call. Editors can also fix a call someone marked wrongly. The link itself
-- works exactly as before. Safe to run twice. Two functions from 122 are replaced here, so if
-- 122 is ever run again, run this one after it.

-- The batch these calls belong to: from the link's token while both switches are on, or from the
-- batch's own id for a signed-in A/L editor. Null for everyone else.
create or replace function public.al_call_campaign(p_token uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id from public.al_campaigns c
  where (c.progress_token = p_token and c.progress_contacts and c.progress_calling)
     or (c.id = p_token and (select public.has_page('al_results', true)));
$$;

revoke execute on function public.al_call_campaign(uuid) from public, anon, authenticated;

-- As in migration 122, and also for people who can only view A/L Results, by the batch's id.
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
  from (
    select coalesce(
      public.al_call_campaign(p_token),
      (select c.id from public.al_campaigns c where c.id = p_token and (select public.has_page('al_results')))
    ) as id
  ) b
  where b.id is not null;
$$;

revoke execute on function public.al_calls_board(uuid, uuid) from public;
grant execute on function public.al_calls_board(uuid, uuid) to anon, authenticated;

-- An A/L editor corrects any call: its outcome, call back time and note, or takes it away and
-- brings it back. The caller's name and the time of the call stay. Logged.
create or replace function public.al_call_fix(
  p_call uuid, p_outcome text, p_call_back_at timestamptz, p_note text, p_removed boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.al_calls;
  v_removed boolean := coalesce(p_removed, false);
  v_back timestamptz := case when p_outcome = 'call_back' then p_call_back_at end;
begin
  if not public.has_page('al_results', true) then
    raise exception 'You are not allowed to change calls.' using errcode = '42501';
  end if;
  select * into v_old from public.al_calls k where k.id = p_call for update;
  if not found then
    raise exception 'That call no longer exists.' using errcode = 'P0001';
  end if;

  if not v_removed and v_old.kind = 'call' and v_old.undone_at is null then
    if p_outcome is null then
      raise exception 'Choose what happened.' using errcode = 'P0001';
    end if;
    -- A time that was fine when it was saved stays fine, however old it is now.
    if p_outcome = 'call_back' and (p_call_back_at is null or (p_call_back_at is distinct from v_old.call_back_at
        and (p_call_back_at < now() - interval '2 days' or p_call_back_at > now() + interval '90 days'))) then
      raise exception 'Pick a call back time in the next 90 days.' using errcode = 'P0001';
    end if;
  end if;

  if v_removed or v_old.undone_at is not null then
    -- Taking away and bringing back leave what was recorded as it is.
    update public.al_calls k
    set undone_at = case when v_removed then coalesce(k.undone_at, now()) end
    where k.id = p_call;
  else
    update public.al_calls k
    set outcome = p_outcome,
        call_back_at = v_back,
        note = left(trim(coalesce(p_note, '')), 500),
        finished_at = coalesce(k.finished_at, now())
    where k.id = p_call;
  end if;

  perform public.write_activity('al_call.fixed', 'al_campaign', v_old.campaign_id::text, null,
    case when v_removed then 'Took away an A/L call by ' when v_old.undone_at is not null then 'Brought back an A/L call by '
      else 'Fixed an A/L call by ' end || v_old.caller,
    jsonb_build_object('call_id', p_call, 'student_id', v_old.student_id, 'from', v_old.outcome,
      'to', case when v_removed or v_old.undone_at is not null then v_old.outcome else p_outcome end));
end;
$$;

revoke execute on function public.al_call_fix(uuid, text, timestamptz, text, boolean) from public, anon;
grant execute on function public.al_call_fix(uuid, text, timestamptz, text, boolean) to authenticated;
