-- =============================================================================
-- 099: Add students to an exam as their papers arrive
-- Markers can add saved students to an exam, into one of their own halls.
-- Operators can take students with no marks off an exam, many at once. The
-- students themselves always stay in mark_students.
-- Needs 098. Safe to run twice, and safe to run before the new page is live.
-- =============================================================================
create or replace function public.mark_sheets_add(p_exam uuid, p_students uuid[], p_centre uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
  -- null for an Operator, who adds into every hall.
  v_halls uuid[] := public.mark_halls_of((select auth.uid()));
  v_most integer := case when v_halls is null then 5000 else 200 end;
begin
  perform public.mark_require_entry();
  perform public.mark_hold_exam(p_exam, false);
  if v_halls is not null and coalesce(p_centre <> all (v_halls), true) then
    raise exception 'Choose one of your own halls.' using errcode = 'P0001';
  end if;
  if coalesce(cardinality(p_students), 0) > v_most then
    raise exception 'Add up to % students at a time.', to_char(v_most, 'FM9,999') using errcode = 'P0001';
  end if;
  insert into public.mark_sheets (exam_id, student_id, centre_id, added_by)
  select p_exam, s.id, coalesce(p_centre, s.centre_id), (select auth.uid())
  from public.mark_students s
  where s.id = any (p_students)
  order by s.id
  on conflict (exam_id, student_id) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Take students off the exam. Anyone with a mark or "Did not write" stays on it.
create or replace function public.mark_sheets_take_off(p_exam uuid, p_students uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  n integer;
begin
  perform public.mark_require_operator();
  -- Alone, so a mark that is being saved is finished and counted first.
  v_name := public.mark_hold_exam(p_exam, true);
  delete from public.mark_sheets s
  where s.exam_id = p_exam
    and s.student_id = any (p_students)
    and not exists (select 1 from public.mark_entries e where e.sheet_id = s.id and e.status <> 'waiting');
  get diagnostics n = row_count;
  if n > 0 then
    perform public.write_activity('marks.taken_off', 'exam', p_exam::text, null,
      'Took ' || n || case when n = 1 then ' student' else ' students' end || ' with no marks off ' || v_name);
  end if;
  return n;
end;
$$;

revoke all on function public.mark_sheets_add(uuid, uuid[], uuid), public.mark_sheets_take_off(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.mark_sheets_add(uuid, uuid[], uuid), public.mark_sheets_take_off(uuid, uuid[]) to authenticated;
