-- =============================================================================
-- The reviewer finalizes the library paper. Safe to run twice.
--
-- Replaces the hand-over choice and the approvals from 086. When the reviewer of a
-- medium marks their review done, they pick that medium's final paper from its
-- Type set and Review files. The pick is the medium's library file, and it shows in
-- the Paper library as soon as that medium's Type set and Review are both finished.
-- Admins don't pick: it is the reviewer's call (or the type setter's, when the
-- review is skipped or has no owner).
--
-- Choices made before this run keep working (pre-approved ones, and hand-over
-- picks whose reviews are done now show without approvals).
-- paper_library_approvals is left in place but no longer read.
-- =============================================================================

-- Who finalizes a medium: the review owner, else (review skipped or unowned) the type setter.
create or replace function public.library_finalizer(p_paper uuid, p_medium text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.owner_id
  from public.paper_stages s
  where s.paper_id = p_paper
    and s.stage in ('review_' || p_medium, 'typeset_' || p_medium)
    and s.status <> 'skipped'
    and s.owner_id is not null
  order by (s.stage = 'review_' || p_medium) desc
  limit 1;
$$;

-- A medium is in the library once it has a final paper and its Type set and Review are finished.
create or replace function public.library_medium_ok(p_paper uuid, p_medium text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.paper_library_files c
    join public.papers p on p.id = c.paper_id
    where c.paper_id = p_paper and c.medium = p_medium and p.status <> 'cancelled'
      and (
        c.pre_approved
        or not exists (
          select 1 from public.paper_stages s
          where s.paper_id = p_paper
            and s.stage in ('typeset_' || p_medium, 'review_' || p_medium)
            and s.status in ('waiting', 'in_progress')
        )
      )
  );
$$;

create or replace function public.finalize_library_paper(p_paper uuid, p_medium text, p_file uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
  v_paper_medium text;
  v_status text;
  v_old uuid;
  v_label text := case p_medium when 'si' then 'Sinhala' else 'English' end;
begin
  if p_medium is null or p_medium not in ('si', 'en') then
    raise exception 'Choose Sinhala or English.' using errcode = 'P0001';
  end if;
  select title, medium, status into v_title, v_paper_medium, v_status from public.papers where id = p_paper;
  if v_title is null then
    raise exception 'This paper no longer exists.' using errcode = 'P0001';
  end if;
  if p_medium = 'en' and v_paper_medium = 'si' then
    raise exception 'This paper is Sinhala only.' using errcode = 'P0001';
  end if;
  if not public.is_active_member()
     or public.library_finalizer(p_paper, p_medium) is distinct from (select auth.uid()) then
    raise exception 'Only the % reviewer can choose the final % paper.', lower(v_label), v_label using errcode = '42501';
  end if;
  if v_status = 'cancelled' then
    raise exception 'This paper was cancelled.' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.paper_files
    where id = p_file and paper_id = p_paper and stage in ('typeset_' || p_medium, 'review_' || p_medium)
  ) then
    raise exception 'Choose one of the % Type set or Review files.', v_label using errcode = 'P0001';
  end if;

  select file_id into v_old from public.paper_library_files where paper_id = p_paper and medium = p_medium;
  if v_old is not distinct from p_file then
    return;
  end if;

  insert into public.paper_library_files (paper_id, medium, file_id, chosen_by, chosen_at, pre_approved)
  values (p_paper, p_medium, p_file, (select auth.uid()), now(), false)
  on conflict (paper_id, medium) do update
    set file_id = excluded.file_id, chosen_by = excluded.chosen_by, chosen_at = excluded.chosen_at, pre_approved = false;

  -- Changed after the review finished: it's in the library straight away (the notice is sent once).
  perform public.notify_library_paper(p_paper, 'typeset_' || p_medium);

  perform public.write_activity('paper.library_file', 'paper', p_paper::text, null,
    v_title || ': final ' || v_label || ' paper chosen', jsonb_build_object('medium', p_medium, 'file', p_file));
end;
$$;

revoke all on function public.library_finalizer(uuid, text) from public, anon;
revoke all on function public.library_medium_ok(uuid, text) from public, anon;
revoke all on function public.finalize_library_paper(uuid, text, uuid) from public, anon;
grant execute on function public.library_finalizer(uuid, text) to authenticated;
grant execute on function public.library_medium_ok(uuid, text) to authenticated;
grant execute on function public.finalize_library_paper(uuid, text, uuid) to authenticated;

-- The hand-over choice and the approvals are gone.
drop function if exists public.set_library_file(uuid, text, uuid);
drop function if exists public.approve_library_file(uuid, text);
drop function if exists public.library_approvers(uuid, text);
