-- Work and learning. Safe to run twice.
--   1. Ready to log: submissions remember where they came from (source), a task has at most one
--      live work entry, and a member can dismiss one version of a suggestion.
--   2. Guides: versioned team guides with an audience of roles, edited by people with the Guides key.
-- Nothing here changes pay, rates, approvals or existing submissions.

-- -----------------------------------------------------------------------------
-- 1. Ready to log
-- -----------------------------------------------------------------------------
alter table public.submissions add column if not exists source text not null default 'manual';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'submissions_source_check') then
    alter table public.submissions
      add constraint submissions_source_check check (source in ('manual', 'paper', 'task'));
  end if;
end $$;

-- One live work entry per task, however it was logged. A rejected entry frees the task again.
create unique index if not exists submissions_one_live_per_task
  on public.submissions (task_id)
  where task_id is not null and status <> 'rejected';

-- A dismissed suggestion comes back when its version changes (more marked papers, a new quantity).
create table if not exists public.work_suggestion_dismissals (
  user_id      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  ref          text not null check (char_length(ref) between 1 and 120),
  version      text not null check (char_length(version) between 1 and 120),
  dismissed_at timestamptz not null default now(),
  primary key (user_id, ref)
);
alter table public.work_suggestion_dismissals enable row level security;

drop policy if exists "work_suggestion_dismissals own" on public.work_suggestion_dismissals;
create policy "work_suggestion_dismissals own" on public.work_suggestion_dismissals for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
revoke all on public.work_suggestion_dismissals from anon;
grant select, insert, update, delete on public.work_suggestion_dismissals to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Guides
-- -----------------------------------------------------------------------------
-- The Guides key lets a member write and publish guides. Everyone reads what is published for them.
-- Same as 20270125000104 with 'guides' added to the member pages.
create or replace function public.has_page(p_page text, p_edit boolean default false)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when coalesce((select auth.jwt() ->> 'aal'), '') <> 'aal2'
           and not (
             (p_page = 'al_results'
              or (p_page = 'marks' and coalesce(p.page_access ->> 'student_details', 'none') = 'none'))
             and not p.is_admin
             and not exists (
               select 1
               from auth.mfa_factors f
               where f.user_id = p.id
                 and f.factor_type::text = 'totp'
                 and f.status::text = 'verified'
             )
           ) then false
      when p.is_admin and p.is_main_admin then true
      when p.is_admin then
        case coalesce(p.page_access ->> p_page, 'edit')
          when 'edit' then true
          when 'view' then not p_edit
          else false
        end
      when p_page = any (array['papers', 'tasks', 'classes', 'notices', 'student_results', 'students', 'fee_reminders', 'tutes', 'post', 'class_ops', 'al_results', 'student_details', 'marks', 'roster', 'guides']) then
        case p.page_access ->> p_page
          when 'edit' then true
          when 'view' then not p_edit
          else false
        end
      else false
    end
    from public.profiles p
    where p.id = (select auth.uid()) and p.is_active
  ), false);
$$;

create table if not exists public.guides (
  id         uuid primary key default gen_random_uuid(),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.guide_versions (
  id           uuid primary key default gen_random_uuid(),
  guide_id     uuid not null references public.guides (id) on delete cascade,
  version      integer not null check (version >= 1),
  title        text not null check (char_length(btrim(title)) between 1 and 150),
  body         text not null default '' check (char_length(body) <= 20000),
  tags         text[] not null default '{}' check (cardinality(tags) <= 10),
  -- Empty: everyone. Otherwise only members with one of these roles (and guide editors).
  role_ids     uuid[] not null default '{}' check (cardinality(role_ids) <= 30),
  -- Templates and training videos: [{ "label": "...", "url": "https://..." }]
  links        jsonb not null default '[]' check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 10),
  status       text not null default 'draft' check (status in ('draft', 'published', 'superseded', 'archived')),
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  published_at timestamptz,
  unique (guide_id, version)
);
create unique index if not exists guide_versions_one_published on public.guide_versions (guide_id) where status = 'published';
create unique index if not exists guide_versions_one_draft on public.guide_versions (guide_id) where status = 'draft';

alter table public.guides enable row level security;
alter table public.guide_versions enable row level security;

-- Is a published guide for the caller? Skips row security on member_roles and profiles.
create or replace function public.guide_for_me(p_roles uuid[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_active)
    and (
      cardinality(p_roles) = 0
      or exists (select 1 from public.member_roles m where m.user_id = (select auth.uid()) and m.role_id = any (p_roles))
    );
$$;
revoke execute on function public.guide_for_me(uuid[]) from public, anon;
grant execute on function public.guide_for_me(uuid[]) to authenticated;

drop policy if exists "guides read" on public.guides;
create policy "guides read" on public.guides for select to authenticated
  using (public.has_page('guides'));

-- Drafts, old and archived versions are for guide editors only.
drop policy if exists "guide_versions read" on public.guide_versions;
create policy "guide_versions read" on public.guide_versions for select to authenticated
  using (public.has_page('guides') or (status = 'published' and public.guide_for_me(role_ids)));

revoke all on public.guides, public.guide_versions from anon;
revoke insert, update, delete on public.guides, public.guide_versions from authenticated;
grant select on public.guides, public.guide_versions to authenticated;

-- Search runs as the caller, so what they may not read is gone before matching and the limit.
create or replace function public.search_guides(p_text text default '', p_role uuid default null, p_limit integer default 30)
returns table (guide_id uuid, version integer, title text, tags text[], role_ids uuid[], snippet text, published_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select btrim(coalesce(p_text, '')) as t,
           '%' || replace(replace(replace(btrim(coalesce(p_text, '')), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat
  )
  select v.guide_id, v.version, v.title, v.tags, v.role_ids, left(v.body, 220), v.published_at
  from public.guide_versions v, q
  where v.status = 'published'
    and (p_role is null or cardinality(v.role_ids) = 0 or p_role = any (v.role_ids))
    and (
      q.t = ''
      or v.title ilike q.pat
      or v.body ilike q.pat
      or exists (select 1 from unnest(v.tags) tag where tag ilike q.pat)
    )
  order by (q.t <> '' and v.title ilike q.pat) desc, v.title
  limit least(greatest(coalesce(p_limit, 30), 1), 100);
$$;
revoke execute on function public.search_guides(text, uuid, integer) from public, anon;
grant execute on function public.search_guides(text, uuid, integer) to authenticated;

-- Save the draft of a guide (a new guide when p_guide is null). The published version stays
-- readable until the draft is published.
create or replace function public.save_guide_draft(
  p_guide uuid,
  p_title text,
  p_body text,
  p_tags text[],
  p_roles uuid[],
  p_links jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  gid uuid := p_guide;
  next_version integer;
  link jsonb;
begin
  if not public.has_page('guides', true) then
    raise exception 'You can''t edit guides.' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 1 and 150 then
    raise exception 'Give the guide a title of up to 150 characters.' using errcode = 'P0001';
  end if;
  if char_length(coalesce(p_body, '')) > 20000 then
    raise exception 'Keep the guide under 20,000 characters.' using errcode = 'P0001';
  end if;
  if cardinality(coalesce(p_tags, '{}')) > 10
     or exists (select 1 from unnest(coalesce(p_tags, '{}')) t where char_length(btrim(t)) not between 1 and 40) then
    raise exception 'Use up to 10 tags of up to 40 characters.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(coalesce(p_links, '[]')) <> 'array' or jsonb_array_length(coalesce(p_links, '[]')) > 10 then
    raise exception 'Add up to 10 links.' using errcode = 'P0001';
  end if;
  for link in select * from jsonb_array_elements(coalesce(p_links, '[]')) loop
    if jsonb_typeof(link) <> 'object'
       or char_length(btrim(coalesce(link ->> 'label', ''))) not between 1 and 80
       or coalesce(link ->> 'url', '') !~ '^https://[^[:space:]]{3,}$'
       or char_length(link ->> 'url') > 508 then
      raise exception 'Each link needs a name and an https address.' using errcode = 'P0001';
    end if;
  end loop;
  if exists (select 1 from unnest(coalesce(p_roles, '{}')) r where not exists (select 1 from public.roles x where x.id = r)) then
    raise exception 'Choose roles from the list.' using errcode = 'P0001';
  end if;

  if gid is null then
    insert into public.guides (created_by) values (me) returning id into gid;
  else
    perform 1 from public.guides where id = gid for update;
    if not found then
      raise exception 'Guide not found.' using errcode = 'P0001';
    end if;
  end if;

  update public.guide_versions
     set title = btrim(p_title), body = coalesce(p_body, ''), tags = coalesce(p_tags, '{}'),
         role_ids = coalesce(p_roles, '{}'), links = coalesce(p_links, '[]'), created_by = me, created_at = now()
   where guide_id = gid and status = 'draft';
  if not found then
    select coalesce(max(version), 0) + 1 into next_version from public.guide_versions where guide_id = gid;
    insert into public.guide_versions (guide_id, version, title, body, tags, role_ids, links, status, created_by)
    values (gid, next_version, btrim(p_title), coalesce(p_body, ''), coalesce(p_tags, '{}'),
            coalesce(p_roles, '{}'), coalesce(p_links, '[]'), 'draft', me);
  end if;
  return gid;
end;
$$;
revoke execute on function public.save_guide_draft(uuid, text, text, text[], uuid[], jsonb) from public, anon;
grant execute on function public.save_guide_draft(uuid, text, text, text[], uuid[], jsonb) to authenticated;

-- Publish the draft: it replaces the published version in one step.
create or replace function public.publish_guide(p_guide uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v integer;
begin
  if not public.has_page('guides', true) then
    raise exception 'You can''t edit guides.' using errcode = '42501';
  end if;
  perform 1 from public.guides where id = p_guide for update;
  select version into v from public.guide_versions where guide_id = p_guide and status = 'draft';
  if v is null then
    raise exception 'There is no draft to publish.' using errcode = 'P0001';
  end if;
  update public.guide_versions set status = 'superseded' where guide_id = p_guide and status = 'published';
  update public.guide_versions set status = 'published', published_at = now() where guide_id = p_guide and version = v;
  return v;
end;
$$;
revoke execute on function public.publish_guide(uuid) from public, anon;
grant execute on function public.publish_guide(uuid) to authenticated;

-- Take a guide out of search. Its draft, if any, stays for editors.
create or replace function public.archive_guide(p_guide uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_page('guides', true) then
    raise exception 'You can''t edit guides.' using errcode = '42501';
  end if;
  perform 1 from public.guides where id = p_guide for update;
  update public.guide_versions set status = 'archived' where guide_id = p_guide and status = 'published';
  if not found then
    raise exception 'This guide is not published.' using errcode = 'P0001';
  end if;
end;
$$;
revoke execute on function public.archive_guide(uuid) from public, anon;
grant execute on function public.archive_guide(uuid) to authenticated;

-- Throw away a draft. A guide that was never published goes with it.
create or replace function public.discard_guide_draft(p_guide uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_page('guides', true) then
    raise exception 'You can''t edit guides.' using errcode = '42501';
  end if;
  perform 1 from public.guides where id = p_guide for update;
  delete from public.guide_versions where guide_id = p_guide and status = 'draft';
  if not exists (select 1 from public.guide_versions where guide_id = p_guide) then
    delete from public.guides where id = p_guide;
  end if;
end;
$$;
revoke execute on function public.discard_guide_draft(uuid) from public, anon;
grant execute on function public.discard_guide_draft(uuid) to authenticated;
