-- Speed Post labels: a design for each layout (classic, city first or form), and the sender details
-- that print on every sender label. Safe to run twice. Run after 20270214000124.

-- -----------------------------------------------------------------------------
-- Layouts may now name their design. Everything else is still refused, so no personal data can be stored.
-- -----------------------------------------------------------------------------
alter table public.post_label_layouts drop constraint if exists post_label_layouts_layout_check;
alter table public.post_label_layouts add constraint post_label_layouts_layout_check check (
  jsonb_typeof(layout) = 'object'
  and (layout - array['orientation', 'cols', 'rows', 'margin', 'gap', 'cutLines', 'showSlot', 'fontPt', 'fields', 'design']) = '{}'::jsonb
  and octet_length(layout::text) <= 2000
  and coalesce(layout ->> 'design', 'classic') in ('classic', 'city', 'form'));

alter table public.post_label_jobs drop constraint if exists post_label_jobs_layout_check;
alter table public.post_label_jobs add constraint post_label_jobs_layout_check check (
  jsonb_typeof(layout) = 'object'
  and (layout - array['orientation', 'cols', 'rows', 'margin', 'gap', 'cutLines', 'showSlot', 'fontPt', 'fields', 'design']) = '{}'::jsonb
  and octet_length(layout::text) <= 2000
  and coalesce(layout ->> 'design', 'classic') in ('classic', 'city', 'form'));

-- -----------------------------------------------------------------------------
-- The sender: one set of details for the whole team, with the sheet they print on.
-- -----------------------------------------------------------------------------
create table if not exists public.post_sender (
  id         boolean primary key default true check (id),
  name       text not null check (char_length(name) between 1 and 150),
  address    text not null check (char_length(address) between 1 and 500),
  city       text not null default '' check (char_length(city) <= 100),
  phone1     text check (phone1 ~ '^0[0-9]{9}$'),
  phone2     text check (phone2 ~ '^0[0-9]{9}$'),
  layout     jsonb not null check (
               jsonb_typeof(layout) = 'object'
               and (layout - array['orientation', 'cols', 'rows', 'margin', 'gap', 'cutLines', 'showSlot', 'fontPt', 'fields', 'design']) = '{}'::jsonb
               and octet_length(layout::text) <= 2000
               and coalesce(layout ->> 'design', 'classic') in ('classic', 'city', 'form')),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.post_sender enable row level security;
revoke all on public.post_sender from public, anon, authenticated;

create or replace function public.post_sender_get()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.has_page('post') or exists (
            select 1 from public.post_round_assignments a join public.post_rounds r on r.id = a.round_id and r.status = 'packing'
            where a.duty = 'label' and public.post_duty(a.round_id, 'label') and a.staff_id = (select auth.uid()))) then
    raise exception 'You are not allowed to see Speed Post labels.' using errcode = '42501';
  end if;
  return (select jsonb_build_object('name', s.name, 'address', s.address, 'city', s.city,
                                    'phone1', s.phone1, 'phone2', s.phone2, 'layout', s.layout)
            from public.post_sender s);
end;
$$;

create or replace function public.post_sender_save(
  p_name text, p_address text, p_city text, p_phone1 text, p_phone2 text, p_layout jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to change the sender details.' using errcode = '42501';
  end if;
  insert into public.post_sender (name, address, city, phone1, phone2, layout, updated_by)
  values (trim(p_name), trim(p_address), trim(coalesce(p_city, '')), nullif(trim(p_phone1), ''), nullif(trim(p_phone2), ''),
          p_layout, (select auth.uid()))
  on conflict (id) do update set
    name = excluded.name, address = excluded.address, city = excluded.city, phone1 = excluded.phone1,
    phone2 = excluded.phone2, layout = excluded.layout, updated_by = excluded.updated_by, updated_at = now();
  perform public.write_activity('post.sender_saved', 'post_sender', null, null, 'Saved the sender details', '{}'::jsonb);
end;
$$;

revoke all on function public.post_sender_get() from public, anon;
revoke all on function public.post_sender_save(text, text, text, text, text, jsonb) from public, anon;
grant execute on function public.post_sender_get() to authenticated;
grant execute on function public.post_sender_save(text, text, text, text, text, jsonb) to authenticated;
