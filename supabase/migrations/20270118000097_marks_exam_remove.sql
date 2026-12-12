-- =============================================================================
-- 097: Remove an exam from the Marks desk
-- Takes away its setup, its list of students, who has which paper and the paper
-- counts. The exam, its full marks and the students stay. It is refused while any
-- paper has a mark, so marks are never lost here.
-- Safe to run twice.
-- =============================================================================
create or replace function public.mark_exam_remove(p_exam uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  n integer;
begin
  perform public.mark_require_operator();
  v_name := public.mark_hold_exam(p_exam, true);
  select count(*) into n
  from public.mark_sheets s
  join public.mark_entries e on e.sheet_id = s.id
  where s.exam_id = p_exam and e.status <> 'waiting';
  if n > 0 then
    raise exception '%', case when n = 1 then '1 paper already has a mark. Clear it first.'
      else n || ' papers already have marks. Clear them first.' end
      using errcode = 'P0001';
  end if;
  delete from public.mark_exams where exam_id = p_exam;
  perform public.write_activity('marks.removed', 'exam', p_exam::text, null, 'Removed ' || v_name || ' from the Marks desk');
end;
$$;

revoke all on function public.mark_exam_remove(uuid) from public, anon, authenticated;
grant execute on function public.mark_exam_remove(uuid) to authenticated;
