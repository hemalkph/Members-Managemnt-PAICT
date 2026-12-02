-- =============================================================================
-- Paper library: one approved paper per medium. Safe to run twice.
--
-- Each question paper shows in the library as its Sinhala paper and its English
-- paper only (no separate hand-over row). For each medium:
--   paper_library_files      The hand-over file chosen as that medium's paper
--                            (by the hand-over owner or a Papers editor).
--   paper_library_approvals  The type setter's and the reviewer's approvals of that
--                            exact file. Choosing another file needs them again.
-- A medium shows once every approver (the owners of its Type set and Review stages,
-- leaving out skipped or unowned stages) has approved the chosen file.
--
-- Papers in the library when this first runs stay there: their choice is filled in
-- as pre-approved (a hand-over file named like the medium, else the Type set correct
-- paper). This runs once (app_settings.library_choices_backfilled).
-- =============================================================================

create table if not exists public.paper_library_files (
  paper_id uuid not null references public.papers (id) on delete cascade,
  medium text not null check (medium in ('si', 'en')),
  file_id uuid not null references public.paper_files (id) on delete cascade,
  chosen_by uuid references public.profiles (id) on delete set null,
  chosen_at timestamptz not null default now(),
  pre_approved boolean not null default false,
  primary key (paper_id, medium)
);
create index if not exists paper_library_files_file_idx on public.paper_library_files (file_id);

create table if not exists public.paper_library_approvals (
  paper_id uuid not null references public.papers (id) on delete cascade,
  medium text not null check (medium in ('si', 'en')),
  user_id uuid not null references public.profiles (id) on delete cascade,
  file_id uuid not null references public.paper_files (id) on delete cascade,
  approved_at timestamptz not null default now(),
  primary key (paper_id, medium, user_id)
);
create index if not exists paper_library_approvals_file_idx on public.paper_library_approvals (file_id);

alter table public.paper_library_files enable row level security;
alter table public.paper_library_approvals enable row level security;

drop policy if exists "Members read library choices" on public.paper_library_files;
create policy "Members read library choices" on public.paper_library_files
  for select to authenticated using ((select public.is_active_member()) or (select public.is_admin()));
drop policy if exists "Members read library approvals" on public.paper_library_approvals;
create policy "Members read library approvals" on public.paper_library_approvals
  for select to authenticated using ((select public.is_active_member()) or (select public.is_admin()));

revoke all on public.paper_library_files, public.paper_library_approvals from anon;

-- The people who must approve a medium's paper: its Type set and Review owners.
create or replace function public.library_approvers(p_paper uuid, p_medium text)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select distinct s.owner_id
  from public.paper_stages s
  where s.paper_id = p_paper
    and s.stage in ('typeset_' || p_medium, 'review_' || p_medium)
    and s.status <> 'skipped'
    and s.owner_id is not null;
$$;

-- A medium's chosen paper is fully approved (and the paper isn't cancelled).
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
          select 1 from public.library_approvers(p_paper, p_medium) as a(user_id)
          where not exists (
            select 1 from public.paper_library_approvals ap
            where ap.paper_id = c.paper_id and ap.medium = c.medium
              and ap.user_id = a.user_id and ap.file_id = c.file_id
          )
        )
      )
  );
$$;

create or replace function public.set_library_file(p_paper uuid, p_medium text, p_file uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
  v_paper_medium text;
  v_old uuid;
  v_label text := case p_medium when 'si' then 'Sinhala' else 'English' end;
  who uuid;
begin
  if p_medium not in ('si', 'en') then
    raise exception 'Choose Sinhala or English.' using errcode = 'P0001';
  end if;
  if not public.can_manage_stage_files(p_paper, 'handover') then
    raise exception 'Only the hand-over owner or a Papers editor can choose library papers.' using errcode = '42501';
  end if;
  select title, medium into v_title, v_paper_medium from public.papers where id = p_paper;
  if v_title is null then
    raise exception 'This paper no longer exists.' using errcode = 'P0001';
  end if;
  if p_medium = 'en' and v_paper_medium = 'si' then
    raise exception 'This paper is Sinhala only.' using errcode = 'P0001';
  end if;

  if p_file is null then
    delete from public.paper_library_files where paper_id = p_paper and medium = p_medium;
    perform public.write_activity('paper.library_file', 'paper', p_paper::text, null,
      v_title || ': ' || v_label || ' library paper cleared', jsonb_build_object('medium', p_medium));
    return;
  end if;

  if not exists (select 1 from public.paper_files where id = p_file and paper_id = p_paper and stage = 'handover') then
    raise exception 'Choose one of this paper''s hand-over files.' using errcode = 'P0001';
  end if;

  select file_id into v_old from public.paper_library_files where paper_id = p_paper and medium = p_medium;
  if v_old is not distinct from p_file then
    return;
  end if;

  insert into public.paper_library_files (paper_id, medium, file_id, chosen_by, chosen_at, pre_approved)
  values (p_paper, p_medium, p_file, (select auth.uid()), now(), false)
  on conflict (paper_id, medium) do update
    set file_id = excluded.file_id, chosen_by = excluded.chosen_by, chosen_at = excluded.chosen_at, pre_approved = false;

  -- No approvers (skipped or unowned stages): choosing is enough, so it's in the library now.
  if public.library_medium_ok(p_paper, p_medium) then
    perform public.notify_library_paper(p_paper, case p_medium when 'si' then 'typeset_si' else 'typeset_en' end);
  end if;

  for who in select a from public.library_approvers(p_paper, p_medium) as a loop
    perform public.notify(
      who,
      'library.approve',
      'Approve the ' || v_label || ' paper of ' || v_title || ' for the library',
      'Check the chosen file and approve it so it shows in the Paper library.',
      '/papers/' || p_paper,
      'library-approve:' || p_paper || ':' || p_medium || ':' || p_file
    );
  end loop;

  perform public.write_activity('paper.library_file', 'paper', p_paper::text, null,
    v_title || ': ' || v_label || ' library paper chosen', jsonb_build_object('medium', p_medium, 'file', p_file));
end;
$$;

create or replace function public.approve_library_file(p_paper uuid, p_medium text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_file uuid;
  v_title text;
  v_was_ok boolean;
begin
  if not exists (
    select 1 from public.library_approvers(p_paper, p_medium) as a(user_id) where a.user_id = (select auth.uid())
  ) or not public.is_active_member() then
    raise exception 'Only this medium''s type setter or reviewer can approve it.' using errcode = '42501';
  end if;
  select file_id into v_file from public.paper_library_files where paper_id = p_paper and medium = p_medium;
  if v_file is null then
    raise exception 'No file has been chosen for the library yet.' using errcode = 'P0001';
  end if;

  v_was_ok := public.library_medium_ok(p_paper, p_medium);
  insert into public.paper_library_approvals (paper_id, medium, user_id, file_id, approved_at)
  values (p_paper, p_medium, (select auth.uid()), v_file, now())
  on conflict (paper_id, medium, user_id) do update set file_id = excluded.file_id, approved_at = excluded.approved_at;

  select title into v_title from public.papers where id = p_paper;
  perform public.write_activity('paper.library_approve', 'paper', p_paper::text, null,
    v_title || ': ' || case p_medium when 'si' then 'Sinhala' else 'English' end || ' library paper approved',
    jsonb_build_object('medium', p_medium, 'file', v_file));

  if not v_was_ok and public.library_medium_ok(p_paper, p_medium) then
    perform public.notify_library_paper(p_paper, case p_medium when 'si' then 'typeset_si' else 'typeset_en' end);
  end if;
end;
$$;

revoke execute on function public.library_approvers(uuid, text) from public, anon;
revoke execute on function public.library_medium_ok(uuid, text) from public, anon;
revoke execute on function public.set_library_file(uuid, text, uuid) from public, anon;
revoke execute on function public.approve_library_file(uuid, text) from public, anon;
grant execute on function public.library_approvers(uuid, text) to authenticated;
grant execute on function public.library_medium_ok(uuid, text) to authenticated;
grant execute on function public.set_library_file(uuid, text, uuid) to authenticated;
grant execute on function public.approve_library_file(uuid, text) to authenticated;

-- Question papers follow the approved choice; the hand-over row is gone; marking
-- schemes are unchanged.
create or replace function public.library_file_ok(p_paper uuid, p_stage text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_stage = 'typeset_si' then public.library_medium_ok(p_paper, 'si')
    when p_stage = 'typeset_en' then public.library_medium_ok(p_paper, 'en')
    when p_stage in ('scheme', 'scheme_rewrite', 'scheme_en') then
      exists (select 1 from public.papers p where p.id = p_paper and p.status <> 'cancelled')
      and not exists (select 1 from public.paper_stages s
                      where s.paper_id = p_paper and s.stage in ('scheme', 'scheme_rewrite', 'scheme_en')
                        and s.status in ('waiting', 'in_progress'))
      and exists (select 1 from public.paper_stages s
                  where s.paper_id = p_paper and s.stage in ('scheme', 'scheme_rewrite', 'scheme_en')
                    and s.status = 'done')
    else false
  end;
$$;

-- One file: is it in the library? (Approved medium paper, or a finished marking scheme.)
create or replace function public.library_file_visible(p_file uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.paper_library_files c
    where c.file_id = p_file and public.library_medium_ok(c.paper_id, c.medium)
  ) or exists (
    select 1 from public.paper_files f
    where f.id = p_file and f.stage in ('scheme', 'scheme_rewrite', 'scheme_en')
      and public.library_file_ok(f.paper_id, f.stage)
  );
$$;

revoke all on function public.library_file_visible(uuid) from public, anon;
grant execute on function public.library_file_visible(uuid) to authenticated;

create or replace function public.paper_library()
returns table (
  file_id uuid, paper_id uuid, title text, kind text, part text, medium text, exam_day date,
  exam_name text, batch_name text, stage text, version integer, file_name text, size_bytes bigint,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select f.id, p.id, p.title, p.kind, p.part, p.medium, p.exam_day, e.name, b.name,
         case c.medium when 'si' then 'typeset_si' else 'typeset_en' end,
         f.version, f.file_name, f.size_bytes, f.created_at
  from public.paper_library_files c
  join public.paper_files f on f.id = c.file_id
  join public.papers p on p.id = c.paper_id
  left join public.exams e on e.id = p.exam_id
  left join public.batches b on b.id = e.batch_id
  where (public.is_active_member() or public.is_admin())
    and public.library_medium_ok(c.paper_id, c.medium)
  union all
  select * from (
    select distinct on (f.paper_id, f.stage)
           f.id, p.id, p.title, p.kind, p.part, p.medium, p.exam_day, e.name, b.name,
           f.stage, f.version, f.file_name, f.size_bytes, f.created_at
    from public.paper_files f
    join public.papers p on p.id = f.paper_id
    left join public.exams e on e.id = p.exam_id
    left join public.batches b on b.id = e.batch_id
    where (public.is_active_member() or public.is_admin())
      and f.stage in ('scheme', 'scheme_rewrite', 'scheme_en')
      and public.library_file_ok(f.paper_id, f.stage)
    order by f.paper_id, f.stage, f.is_main desc, f.version desc
  ) schemes;
$$;

revoke all on function public.paper_library() from public, anon;
grant execute on function public.paper_library() to authenticated;

-- Members open a library file only when that exact file is in the library.
drop policy if exists "paper_files: library for members" on public.paper_files;
create policy "paper_files: library for members" on public.paper_files for select to authenticated
  using (public.is_active_member() and public.library_file_visible(id));

drop policy if exists "papers bucket: library for members" on storage.objects;
create policy "papers bucket: library for members"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'papers'
    and public.is_active_member()
    and exists (
      select 1 from public.paper_files f
      where f.storage_path = name and public.library_file_visible(f.id)
    )
  );

-- The library notice (labels from 085), now that a medium's file is its chosen
-- hand-over file: no check for a file in the Type set stage itself.
create or replace function public.notify_library_paper(p_paper uuid, p_stage text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  paper_title text;
  label text;
  who record;
begin
  if p_stage not in ('typeset_si', 'typeset_en') or not public.library_file_ok(p_paper, p_stage) then
    return;
  end if;

  select title into paper_title from public.papers where id = p_paper;
  label := paper_title || ' – ' || case p_stage when 'typeset_si' then 'Sinhala' else 'English' end;

  for who in
    select distinct l.id, l.notice, mr.user_id
    from public.library_labels l
    join public.library_label_roles lr on lr.label_id = l.id
    join public.member_roles mr on mr.role_id = lr.role_id
    where l.notice is not null
  loop
    perform public.notify(
      who.user_id,
      'library.new',
      'New in the paper library: ' || label,
      who.notice,
      '/library',
      'library:' || who.id || ':' || p_paper || ':' || p_stage
    );
  end loop;
end;
$$;

-- Papers in the library today stay there: on the first run only, each medium that
-- today's rule shows (its review done, or skipped with the type setting done) gets a
-- pre-approved choice. Later runs skip this, so a re-run never approves a paper that
-- was still in review, or brings back a choice someone cleared.
alter table public.app_settings add column if not exists library_choices_backfilled boolean not null default false;

do $$
begin
  if (select library_choices_backfilled from public.app_settings where id) then
    return;
  end if;

  insert into public.paper_library_files (paper_id, medium, file_id, pre_approved)
  select m.paper_id, m.medium, m.file_id, true
  from (
    select p.id as paper_id, md.medium,
      coalesce(
        (select f.id from public.paper_files f
         where f.paper_id = p.id and f.stage = 'handover'
           and f.file_name ~* case md.medium
             when 'si' then '(^|[^a-z])(sm|si|sin|sinhala)([^a-z]|$)'
             else '(^|[^a-z])(em|en|eng|english)([^a-z]|$)' end
         order by f.version desc limit 1),
        (select f.id from public.paper_files f
         where f.paper_id = p.id and f.stage = 'typeset_' || md.medium
         order by f.is_main desc, f.version desc limit 1)
      ) as file_id
    from public.papers p
    cross join (values ('si'), ('en')) as md(medium)
    where p.status <> 'cancelled'
      and (md.medium = 'si' or p.medium <> 'si')
      and exists (
        select 1
        from public.paper_stages r
        join public.paper_stages t on t.paper_id = r.paper_id and t.stage = 'typeset_' || md.medium
        where r.paper_id = p.id and r.stage = 'review_' || md.medium
          and (r.status = 'done' or (r.status = 'skipped' and t.status = 'done'))
      )
  ) m
  where m.file_id is not null
  on conflict (paper_id, medium) do nothing;

  update public.app_settings set library_choices_backfilled = true where id;
end;
$$;
