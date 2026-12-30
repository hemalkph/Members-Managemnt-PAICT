-- =============================================================================
-- Label studio: labels made straight from lists, without a round.
-- Safe to run more than once.
--
--   post_label_sets   One saved set of labels: its classes, students, the tutes typed for them, and how the
--                     labels look. Nothing here reads or changes Tute stock, class folders or rounds.
--   rev               Raised by every save. A save from an older copy is refused, so two people who have the
--                     same set open never overwrite each other.
--
-- Only people who can edit Speed Post may see or change a set, because it holds names and addresses.
-- =============================================================================

create table if not exists public.post_label_sets (
  id         uuid primary key,
  name       text not null check (char_length(trim(name)) between 1 and 80),
  doc        jsonb not null check (
               jsonb_typeof(doc) = 'object'
               and jsonb_typeof(doc -> 'classes') = 'array'
               and octet_length(doc::text) <= 4000000),
  rev        integer not null default 1,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists post_label_sets_updated_idx on public.post_label_sets (updated_at desc);

alter table public.post_label_sets enable row level security;
revoke all on public.post_label_sets from public, anon, authenticated;

create or replace function public.post_label_sets_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to use the Label studio.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', s.id, 'name', s.name, 'updated_at', s.updated_at, 'by', p.full_name,
             'classes', (select coalesce(jsonb_agg(jsonb_build_object(
                                  'tray', c.v -> 'tray', 'name', c.v ->> 'name', 'special', c.v -> 'special',
                                  'labels', jsonb_array_length(c.v -> 'rows')) order by c.n), '[]'::jsonb)
                           from jsonb_array_elements(s.doc -> 'classes') with ordinality c(v, n)))
             order by s.updated_at desc)
      from public.post_label_sets s
      left join public.profiles p on p.id = s.updated_by), '[]'::jsonb);
end;
$$;

create or replace function public.post_label_set_get(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to use the Label studio.' using errcode = '42501';
  end if;
  return (select jsonb_build_object('id', id, 'name', name, 'doc', doc, 'rev', rev)
            from public.post_label_sets where id = p_id);
end;
$$;

-- p_rev is the revision the person has open, 0 for a new set. Returns the new revision.
create or replace function public.post_label_set_save(p_id uuid, p_name text, p_doc jsonb, p_rev integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me  uuid := (select auth.uid());
  now_rev integer;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to use the Label studio.' using errcode = '42501';
  end if;
  if p_rev = 0 then
    insert into public.post_label_sets (id, name, doc, created_by, updated_by)
    values (p_id, trim(p_name), p_doc, me, me)
    returning rev into now_rev;
    perform public.write_activity('post.label_set_made', 'post_label_set', p_id::text, null,
      'Made the labels ' || trim(p_name), '{}'::jsonb);
    return now_rev;
  end if;
  update public.post_label_sets
     set name = trim(p_name), doc = p_doc, rev = rev + 1, updated_by = me, updated_at = now()
   where id = p_id and rev = p_rev
  returning rev into now_rev;
  if now_rev is null then
    raise exception 'These labels were changed or deleted somewhere else. Open them again to see the newest.' using errcode = 'P0001';
  end if;
  return now_rev;
end;
$$;

create or replace function public.post_label_set_delete(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  nm text;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to use the Label studio.' using errcode = '42501';
  end if;
  delete from public.post_label_sets where id = p_id returning name into nm;
  if nm is not null then
    perform public.write_activity('post.label_set_deleted', 'post_label_set', p_id::text, null,
      'Deleted the labels ' || nm, '{}'::jsonb);
  end if;
end;
$$;

revoke all on function public.post_label_sets_list() from public, anon;
revoke all on function public.post_label_set_get(uuid) from public, anon;
revoke all on function public.post_label_set_save(uuid, text, jsonb, integer) from public, anon;
revoke all on function public.post_label_set_delete(uuid) from public, anon;
grant execute on function public.post_label_sets_list() to authenticated;
grant execute on function public.post_label_set_get(uuid) to authenticated;
grant execute on function public.post_label_set_save(uuid, text, jsonb, integer) to authenticated;
grant execute on function public.post_label_set_delete(uuid) to authenticated;
