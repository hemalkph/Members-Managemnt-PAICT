-- =============================================================================
-- 095: Exports of marks in the activity log
-- The file itself is made in the browser. This only writes who exported which exam,
-- how many students were in the file, and whether it had their emails.
-- Safe to run twice.
-- =============================================================================
create or replace function public.mark_exported(p_exam uuid, p_kind text, p_students integer, p_emails boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  perform public.mark_require_operator();
  select x.name into v_name
  from public.exams x join public.mark_exams m on m.exam_id = x.id
  where x.id = p_exam;
  if v_name is null then
    raise exception 'This exam is not open for marking.' using errcode = 'P0001';
  end if;
  if p_kind is null or p_kind not in ('lms', 'excel') or p_students is null or p_students < 1 then
    raise exception 'There is nothing to export.' using errcode = 'P0001';
  end if;
  perform public.write_activity('marks.exported', 'exam', p_exam::text, null,
    'Exported the marks of ' || p_students || case when p_students = 1 then ' student' else ' students' end
      || ' in ' || v_name || case when p_kind = 'lms' then ' for the LMS' else '' end
      || case when p_emails then ', with their emails' else '' end,
    jsonb_build_object('kind', p_kind, 'students', p_students, 'emails', coalesce(p_emails, false)));
end;
$$;

revoke execute on function public.mark_exported(uuid, text, integer, boolean) from public, anon;
grant execute on function public.mark_exported(uuid, text, integer, boolean) to authenticated;
