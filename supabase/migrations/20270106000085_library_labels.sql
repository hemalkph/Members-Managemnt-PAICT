-- =============================================================================
-- Paper library labels: admins decide who is told when a paper reaches the
-- Paper library, and the WhatsApp message they get. Safe to run twice.
--
--   library_labels         A name, a WhatsApp message (with {first_name}, {name},
--                          {paper}, {files}, {link}) and an optional in-app notice.
--   library_label_roles    The label's roles, by id, so renaming a role changes
--                          nothing. Deleting a role or label removes the link.
--   save_library_label()   Admins only. Inserts or edits a label and replaces its roles.
--   delete_library_label() Admins only.
--
-- The first run creates Print and LMS from today's roles and wording, so the
-- same people keep getting the same notices.
-- =============================================================================

create table if not exists public.library_labels (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  message text not null check (char_length(btrim(message)) between 1 and 1000),
  notice text check (notice is null or char_length(btrim(notice)) between 1 and 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);

create unique index if not exists library_labels_name_key on public.library_labels (lower(btrim(name)));

create table if not exists public.library_label_roles (
  label_id uuid not null references public.library_labels (id) on delete cascade,
  role_id uuid not null references public.roles (id) on delete cascade,
  primary key (label_id, role_id)
);

create index if not exists library_label_roles_role_idx on public.library_label_roles (role_id);

alter table public.library_labels enable row level security;
alter table public.library_label_roles enable row level security;

drop policy if exists "Admins read library labels" on public.library_labels;
create policy "Admins read library labels" on public.library_labels
  for select to authenticated using ((select public.is_admin()));

drop policy if exists "Admins read library label roles" on public.library_label_roles;
create policy "Admins read library label roles" on public.library_label_roles
  for select to authenticated using ((select public.is_admin()));

revoke all on public.library_labels, public.library_label_roles from anon;

create or replace function public.save_library_label(
  p_id uuid,
  p_name text,
  p_message text,
  p_notice text,
  p_roles uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_name text := btrim(coalesce(p_name, ''));
  v_message text := btrim(coalesce(p_message, ''));
  v_notice text := nullif(btrim(coalesce(p_notice, '')), '');
  v_roles uuid[] := coalesce(p_roles, '{}');
begin
  if not public.is_admin() then
    raise exception 'Only admins can change library labels.' using errcode = '42501';
  end if;
  if char_length(v_name) not between 1 and 40 then
    raise exception 'Give the label a name (up to 40 characters).' using errcode = 'P0001';
  end if;
  if char_length(v_message) not between 1 and 1000 then
    raise exception 'Write a message (up to 1000 characters).' using errcode = 'P0001';
  end if;
  if v_notice is not null and char_length(v_notice) > 300 then
    raise exception 'Keep the notice to 300 characters.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.library_labels
    where lower(btrim(name)) = lower(v_name) and id is distinct from p_id
  ) then
    raise exception 'A label with this name already exists.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from unnest(v_roles) as r(id)
    where not exists (select 1 from public.roles where roles.id = r.id)
  ) then
    raise exception 'One of the roles no longer exists.' using errcode = 'P0001';
  end if;

  if p_id is null then
    insert into public.library_labels (name, message, notice, updated_by)
    values (v_name, v_message, v_notice, (select auth.uid()))
    returning id into v_id;
  else
    update public.library_labels
    set name = v_name, message = v_message, notice = v_notice,
        updated_by = (select auth.uid()), updated_at = now()
    where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'This label no longer exists.' using errcode = 'P0001';
    end if;
  end if;

  delete from public.library_label_roles where label_id = v_id;
  insert into public.library_label_roles (label_id, role_id)
  select distinct v_id, r from unnest(v_roles) as r;

  perform public.write_activity('settings.library_label', 'settings', v_id::text, null,
    'Library label "' || v_name || '" saved', jsonb_build_object('roles', cardinality(v_roles)));
  return v_id;
end;
$$;

create or replace function public.delete_library_label(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  if not public.is_admin() then
    raise exception 'Only admins can change library labels.' using errcode = '42501';
  end if;
  delete from public.library_labels where id = p_id returning name into v_name;
  if v_name is not null then
    perform public.write_activity('settings.library_label', 'settings', p_id::text, null,
      'Library label "' || v_name || '" deleted', '{}'::jsonb);
  end if;
end;
$$;

revoke execute on function public.save_library_label(uuid, text, text, text, uuid[]) from public, anon;
revoke execute on function public.delete_library_label(uuid) from public, anon;
grant execute on function public.save_library_label(uuid, text, text, text, uuid[]) to authenticated;
grant execute on function public.delete_library_label(uuid) to authenticated;

-- First run only: Print and LMS, with today's role rule and wording.
do $$
declare
  v_id uuid;
begin
  if exists (select 1 from public.library_labels) then
    return;
  end if;

  insert into public.library_labels (name, message, notice)
  values ('Print',
    'Hi {first_name}, "{paper}" ({files}) is ready in the Paper library. Please download it and send it for printing: {link}',
    'Download it and send it for printing.')
  returning id into v_id;
  insert into public.library_label_roles (label_id, role_id)
  select v_id, id from public.roles where name ilike '%physical%coordinator%';

  insert into public.library_labels (name, message, notice)
  values ('LMS',
    'Hi {first_name}, "{paper}" ({files}) is ready in the Paper library. Please download it and add it to the LMS: {link}',
    'Download it and add it to the LMS.')
  returning id into v_id;
  insert into public.library_label_roles (label_id, role_id)
  select v_id, id from public.roles where name ilike '%lms%admin%';
end;
$$;

-- A paper reaches the library → everyone holding a label's roles gets that label's
-- notice (labels without a notice are WhatsApp only). Once per label, person,
-- paper and language, so a stage reopened and done again doesn't send it twice.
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
  if p_stage not in ('typeset_si', 'typeset_en', 'handover') then
    return;
  end if;
  if not exists (select 1 from public.paper_files where paper_id = p_paper and stage = p_stage)
     or not public.library_file_ok(p_paper, p_stage) then
    return;
  end if;

  select title into paper_title from public.papers where id = p_paper;
  label := paper_title || ' – ' || case p_stage when 'typeset_si' then 'Sinhala' when 'typeset_en' then 'English' else 'final PDF' end;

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
