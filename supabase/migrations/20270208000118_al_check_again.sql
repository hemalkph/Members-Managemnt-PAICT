-- A/L Results: check again
--
-- When the team doubts a saved result, an A/L editor sends the student back to be collected
-- again. The result is cleared so analytics and the progress page stop counting it. A student
-- assigned to someone goes first in that person's queue (in_progress, like a claim they haven't
-- finished); an unassigned one goes back to the open pool. The index number, consent, notes and
-- the assignee stay, so running the result again is quick. Safe to run twice.

create or replace function public.al_students_check_again(p_campaign_id uuid, p_student_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not public.has_page('al_results', true) then
    raise exception 'Only A/L Results editors can send results back.' using errcode = '42501';
  end if;

  update public.al_students s
  set check_status = case when s.assigned_to is null then 'pending' else 'in_progress' end,
      result_source = null,
      doe_name = '',
      stream = '',
      ict_grade = '',
      subjects = '[]'::jsonb,
      general_english_grade = '',
      common_general_test = '',
      z_score = null,
      district_rank = null,
      island_rank = null,
      result_summary = '',
      raw_result_paste = '',
      result_verified = false,
      checked_by = null,
      checked_at = null,
      updated_at = now()
  where s.campaign_id = p_campaign_id
    and s.id = any (coalesce(p_student_ids, '{}'))
    -- Only students with something to redo: a status past the queue or a result on file.
    and (s.check_status not in ('pending', 'in_progress') or s.result_source is not null);

  get diagnostics v_count = row_count;
  if v_count > 0 then
    perform public.write_activity('al_results.check_again', 'al_results', p_campaign_id::text, null,
      'Sent ' || v_count || ' A/L ' || case when v_count = 1 then 'result' else 'results' end
        || ' back to be checked again',
      jsonb_build_object('students', v_count));
  end if;
  return v_count;
end;
$$;

revoke execute on function public.al_students_check_again(uuid, uuid[]) from public, anon;
grant execute on function public.al_students_check_again(uuid, uuid[]) to authenticated;
