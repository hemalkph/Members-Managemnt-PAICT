-- A/L Results: record who exported the workbook
--
-- The Excel file is made in the browser from students already on the page, so the database
-- never sees it leave. This writes one line in the activity log for each export: how many
-- students, and whether phone numbers, email and NIC were in it. It changes no results.
-- Safe to run twice.

create or replace function public.al_results_log_export(p_campaign_id uuid, p_students integer, p_contacts boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
begin
  -- Contact details are for editors only, the same as on the page.
  if not public.has_page('al_results', coalesce(p_contacts, false)) then
    raise exception 'You are not allowed to export A/L results.' using errcode = '42501';
  end if;

  select title into v_title from public.al_campaigns where id = p_campaign_id;
  if v_title is null then
    raise exception 'This batch no longer exists.' using errcode = 'P0002';
  end if;

  perform public.write_activity('al_results.export', 'al_results', p_campaign_id::text, null,
    'Exported ' || greatest(coalesce(p_students, 0), 0) || ' A/L '
      || case when p_students = 1 then 'student' else 'students' end || ' from ' || v_title
      || case when coalesce(p_contacts, false) then ' with contact details' else ' without contact details' end,
    jsonb_build_object('students', greatest(coalesce(p_students, 0), 0), 'contacts', coalesce(p_contacts, false)));
end;
$$;

revoke execute on function public.al_results_log_export(uuid, integer, boolean) from public, anon;
grant execute on function public.al_results_log_export(uuid, integer, boolean) to authenticated;
