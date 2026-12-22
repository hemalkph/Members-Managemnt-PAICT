-- A/L Results: undo for check again
--
-- Check again clears a saved result. This keeps a copy of it first, so an A/L editor can bring
-- it back. Undo restores only the student's latest reset, and only while nothing newer has been
-- saved for them. Changes no existing results. Safe to run twice.

-- When the result was last cleared by check again; null once it is brought back.
alter table public.al_students add column if not exists result_reset_at timestamptz;

create table if not exists public.al_result_resets (
  id          bigint generated always as identity primary key,
  student_id  uuid not null references public.al_students (id) on delete cascade,
  previous    jsonb not null,
  reset_by    uuid references public.profiles (id) on delete set null,
  reset_at    timestamptz not null default now(),
  restored_at timestamptz
);
create index if not exists al_result_resets_student_idx on public.al_result_resets (student_id, id desc);

-- No policies: only the two functions below read or write the copies.
alter table public.al_result_resets enable row level security;
revoke all on public.al_result_resets from public, anon, authenticated;

create or replace function public.al_students_check_again(p_campaign_id uuid, p_student_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_count integer;
begin
  if not public.has_page('al_results', true) then
    raise exception 'Only A/L Results editors can send results back.' using errcode = '42501';
  end if;

  -- Locked first, so the copy and the clearing see the same result.
  select array_agg(x.id)
  into v_ids
  from (
    select s.id
    from public.al_students s
    where s.campaign_id = p_campaign_id
      and s.id = any (coalesce(p_student_ids, '{}'))
      -- Only students with something to redo: a status past the queue or a result on file.
      and (s.check_status not in ('pending', 'in_progress') or s.result_source is not null)
    order by s.id
    for update
  ) x;

  v_count := coalesce(array_length(v_ids, 1), 0);
  if v_count = 0 then
    return 0;
  end if;

  insert into public.al_result_resets (student_id, previous, reset_by)
  select s.id,
    jsonb_build_object(
      'check_status', s.check_status, 'result_source', s.result_source, 'doe_name', s.doe_name,
      'stream', s.stream, 'ict_grade', s.ict_grade, 'subjects', s.subjects,
      'general_english_grade', s.general_english_grade, 'common_general_test', s.common_general_test,
      'z_score', s.z_score, 'district_rank', s.district_rank, 'island_rank', s.island_rank,
      'result_summary', s.result_summary, 'raw_result_paste', s.raw_result_paste,
      'result_verified', s.result_verified, 'checked_by', s.checked_by, 'checked_at', s.checked_at
    ),
    (select auth.uid())
  from public.al_students s
  where s.id = any (v_ids);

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
      result_reset_at = now(),
      updated_at = now()
  where s.id = any (v_ids);

  perform public.write_activity('al_results.check_again', 'al_results', p_campaign_id::text, null,
    'Sent ' || v_count || ' A/L ' || case when v_count = 1 then 'result' else 'results' end
      || ' back to be checked again',
    jsonb_build_object('students', v_count));
  return v_count;
end;
$$;

revoke execute on function public.al_students_check_again(uuid, uuid[]) from public, anon;
grant execute on function public.al_students_check_again(uuid, uuid[]) to authenticated;

-- Returns {"restored": n, "skipped": m}; skipped students keep what they have now.
create or replace function public.al_students_undo_check_again(p_campaign_id uuid, p_student_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_asked integer;
  v_resets bigint[];
  v_count integer;
begin
  if not public.has_page('al_results', true) then
    raise exception 'Only A/L Results editors can bring results back.' using errcode = '42501';
  end if;

  select count(*)
  into v_asked
  from public.al_students s
  where s.campaign_id = p_campaign_id
    and s.id = any (coalesce(p_student_ids, '{}'));

  -- The latest reset of each student that still has no result, holding the student's row.
  select array_agg(x.reset_id)
  into v_resets
  from (
    select r.id as reset_id
    from public.al_students s
    join public.al_result_resets r on r.student_id = s.id
    where s.campaign_id = p_campaign_id
      and s.id = any (coalesce(p_student_ids, '{}'))
      and s.check_status in ('pending', 'in_progress')
      and s.result_source is null
      and s.result_reset_at is not null
      and r.restored_at is null
      and not exists (
        select 1 from public.al_result_resets later where later.student_id = r.student_id and later.id > r.id
      )
    order by s.id
    for update of s
  ) x;

  update public.al_students s
  set check_status = p.check_status,
      result_source = p.result_source,
      doe_name = p.doe_name,
      stream = p.stream,
      ict_grade = p.ict_grade,
      subjects = p.subjects,
      general_english_grade = p.general_english_grade,
      common_general_test = p.common_general_test,
      z_score = p.z_score,
      district_rank = p.district_rank,
      island_rank = p.island_rank,
      result_summary = p.result_summary,
      raw_result_paste = p.raw_result_paste,
      result_verified = p.result_verified,
      -- The person who checked it may have been removed since.
      checked_by = (select pr.id from public.profiles pr where pr.id = p.checked_by),
      checked_at = p.checked_at,
      result_reset_at = null,
      updated_at = now()
  from public.al_result_resets r
  cross join lateral jsonb_populate_record(null::public.al_students, r.previous) p
  where r.id = any (v_resets)
    and s.id = r.student_id;

  get diagnostics v_count = row_count;
  if v_count > 0 then
    update public.al_result_resets r set restored_at = now() where r.id = any (v_resets);
    perform public.write_activity('al_results.check_again_undo', 'al_results', p_campaign_id::text, null,
      'Brought back ' || v_count || ' A/L ' || case when v_count = 1 then 'result' else 'results' end
        || ' that had been sent to be checked again',
      jsonb_build_object('students', v_count));
  end if;
  return jsonb_build_object('restored', v_count, 'skipped', v_asked - v_count);
end;
$$;

revoke execute on function public.al_students_undo_check_again(uuid, uuid[]) from public, anon;
grant execute on function public.al_students_undo_check_again(uuid, uuid[]) to authenticated;
