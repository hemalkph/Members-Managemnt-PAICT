-- A/L Results progress link
--
-- A secret link per batch that shows its progress (analytics and team) without a login, for
-- the owner and teachers. progress_token is null while the link is off. Turning it on or
-- replacing it makes a new random token, so the old link stops at once. Anyone holding the
-- token reads the batch's students (only the fields the analytics draw) plus the team list.
-- Safe to run twice.

alter table public.al_campaigns add column if not exists progress_token uuid unique;

-- On (a new token every time) or off (null). A/L editors only; logged.
create or replace function public.al_progress_link_set(p_campaign uuid, p_on boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old uuid;
  v_new uuid;
begin
  if not public.has_page('al_results', true) then
    raise exception 'You are not allowed to change the progress link.' using errcode = '42501';
  end if;

  select c.progress_token into v_old from public.al_campaigns c where c.id = p_campaign;
  if not found then
    raise exception 'That batch no longer exists.' using errcode = 'P0002';
  end if;

  v_new := case when p_on then gen_random_uuid() else null end;
  update public.al_campaigns c
  set progress_token = v_new,
      updated_at = now()
  where c.id = p_campaign;

  perform public.write_activity('al_campaign.progress_link', 'al_campaign', p_campaign::text, null,
    case
      when not p_on then 'Turned off the A/L Results progress link'
      when v_old is null then 'Turned on the A/L Results progress link'
      else 'Replaced the A/L Results progress link'
    end,
    jsonb_build_object('campaign_id', p_campaign, 'on', p_on));

  return v_new;
end;
$$;

revoke execute on function public.al_progress_link_set(uuid, boolean) from public, anon;
grant execute on function public.al_progress_link_set(uuid, boolean) to authenticated;

-- One batch for whoever holds its link. Students carry an allow list of fields, nothing else.
create or replace function public.al_progress_snapshot(p_token uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_campaign public.al_campaigns;
begin
  -- A null token never matches: "= null" is not true.
  select * into v_campaign from public.al_campaigns c where c.progress_token = p_token;
  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'campaign', jsonb_build_object('id', v_campaign.id, 'title', v_campaign.title, 'exam_year', v_campaign.exam_year),
    'team', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name,
               'is_helper', public.al_user_is_helper(v_campaign.id, p.id)) order by p.full_name)
      from public.profiles p
      where public.al_can_check(p.id) or public.al_user_is_helper(v_campaign.id, p.id)
    ), '[]'::jsonb),
    'students', coalesce((
      select jsonb_agg(
        -- An allow list: only what the analytics and team board draw. student_key (built from the
        -- NIC, phone or email), index numbers, contacts and notes never leave, nor any later column.
        jsonb_build_object(
          'id', s.id, 'campaign_id', s.campaign_id, 'full_name', s.full_name,
          'district', s.district, 'school', s.school, 'institute', s.institute,
          'shy_bucket', s.shy_bucket, 'nic_status', s.nic_status,
          'enrollments', s.enrollments, 'live_sessions', s.live_sessions,
          'recordings_watched', s.recordings_watched, 'study_hours', s.study_hours,
          'papers_written', s.papers_written, 'merged_count', s.merged_count,
          'assigned_to', s.assigned_to, 'assigned_at', s.assigned_at,
          'check_status', s.check_status, 'result_source', s.result_source,
          'stream', s.stream, 'ict_grade', s.ict_grade, 'subjects', s.subjects,
          'general_english_grade', s.general_english_grade, 'common_general_test', s.common_general_test,
          'z_score', s.z_score, 'district_rank', s.district_rank, 'island_rank', s.island_rank,
          'result_summary', s.result_summary, 'result_verified', s.result_verified,
          'checked_by', s.checked_by, 'checked_at', s.checked_at, 'updated_at', s.updated_at
        )
        order by s.enrollments desc, s.full_name asc, s.id asc)
      from public.al_students s
      where s.campaign_id = v_campaign.id
    ), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.al_progress_snapshot(uuid) from public;
grant execute on function public.al_progress_snapshot(uuid) to anon, authenticated;
