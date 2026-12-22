-- A/L Results: contact numbers on the progress link
--
-- A switch per batch, off until an A/L editor turns it on. While it is on, whoever holds the
-- progress link can open a student and read their phone and WhatsApp numbers, one student at
-- a time. The numbers never travel with the full list (al_progress_snapshot is unchanged).
-- Safe to run twice.

alter table public.al_campaigns add column if not exists progress_contacts boolean not null default false;

-- A/L editors only; logged.
create or replace function public.al_progress_contacts_set(p_campaign uuid, p_on boolean)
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
  set progress_contacts = coalesce(p_on, false),
      updated_at = now()
  where c.id = p_campaign;
  if not found then
    raise exception 'That batch no longer exists.' using errcode = 'P0002';
  end if;

  perform public.write_activity('al_campaign.progress_contacts', 'al_campaign', p_campaign::text, null,
    case when p_on then 'Turned on contact numbers on the A/L Results progress link'
      else 'Turned off contact numbers on the A/L Results progress link' end,
    jsonb_build_object('campaign_id', p_campaign, 'on', coalesce(p_on, false)));
end;
$$;

revoke execute on function public.al_progress_contacts_set(uuid, boolean) from public, anon;
grant execute on function public.al_progress_contacts_set(uuid, boolean) to authenticated;

-- One student's numbers. Null when the link is off or old, the switch is off, or the student
-- is in another batch.
create or replace function public.al_progress_contact(p_token uuid, p_student uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('mobile', coalesce(s.mobile_norm, s.mobile), 'whatsapp', coalesce(s.whatsapp_norm, s.whatsapp))
  from public.al_campaigns c
  join public.al_students s on s.campaign_id = c.id
  where c.progress_token = p_token and c.progress_contacts and s.id = p_student;
$$;

revoke execute on function public.al_progress_contact(uuid, uuid) from public;
grant execute on function public.al_progress_contact(uuid, uuid) to anon, authenticated;
