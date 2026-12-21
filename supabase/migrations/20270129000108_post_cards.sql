-- =============================================================================
-- Speed Post class cards and reviewed monthly drafts (docs/SPEED_POST_SYSTEM_PLAN.md).
-- Safe to run more than once. The old list functions keep their signatures and now
-- write the class's default card, so the live site keeps working before the new pages ship.
--
--   batches.post_pilot   Server-side pilot flag, off by default.
--   post_cards           A class card (several may link to one class) or a specials card (no class).
--   post_month_lists,    Now keyed by card and month instead of class and month.
--   post_list_students
--   post_drafts          One open draft per batch and posting month; revision guards stale saves.
--   post_uploads         A staged list file for one card, owned by who staged it, kept for a day.
--   post_draft_rows      Every source row of every card in the draft, with the reviewed values.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Pilot flag and cards
-- -----------------------------------------------------------------------------
alter table public.batches add column if not exists post_pilot boolean not null default false;

create table if not exists public.post_cards (
  id          uuid primary key default gen_random_uuid(),
  batch_id    uuid not null references public.batches (id) on delete restrict,
  class_id    uuid references public.fee_classes (id) on delete cascade,
  name        text not null check (char_length(trim(name)) between 1 and 120),
  -- The reference prefix on the LMS export, e.g. 27GR or 27GRF.P.
  code        text check (code is null or code ~ '^[A-Z0-9][A-Z0-9.]{0,19}$'),
  ref_pattern text check (ref_pattern is null or char_length(ref_pattern) <= 60),
  is_default  boolean not null default false,
  archived_at timestamptz,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  unique (id, class_id)
);
create unique index if not exists post_cards_code_unique on public.post_cards (batch_id, code) where code is not null;
create unique index if not exists post_cards_default_unique on public.post_cards (class_id) where is_default;
create index if not exists post_cards_batch_idx on public.post_cards (batch_id);

insert into public.post_cards (batch_id, class_id, name, is_default)
select fc.batch_id, fc.id, fc.name, true
from public.fee_classes fc
where not exists (select 1 from public.post_cards c where c.class_id = fc.id and c.is_default);

-- The class's default card, made on first use for classes added later.
create or replace function public.post_default_card(p_class uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  cid uuid;
begin
  select id into cid from public.post_cards where class_id = p_class and is_default;
  if cid is null then
    insert into public.post_cards (batch_id, class_id, name, is_default)
    select batch_id, id, name, true from public.fee_classes where id = p_class
    on conflict (class_id) where is_default do nothing
    returning id into cid;
    if cid is null then
      select id into cid from public.post_cards where class_id = p_class and is_default;
    end if;
  end if;
  return cid;
end;
$$;

-- New classes get their default card straight away.
create or replace function public.post_cards_class_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.post_default_card(new.id);
  return new;
end;
$$;
drop trigger if exists post_cards_class_added on public.fee_classes;
create trigger post_cards_class_added after insert on public.fee_classes
  for each row execute function public.post_cards_class_added();
revoke all on function public.post_cards_class_added() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Lists are kept per card and month
-- -----------------------------------------------------------------------------
alter table public.post_month_lists add column if not exists card_id uuid references public.post_cards (id) on delete cascade;
update public.post_month_lists l set card_id = c.id
from public.post_cards c
where l.card_id is null and c.class_id = l.class_id and c.is_default;
alter table public.post_month_lists alter column card_id set not null;

alter table public.post_list_students add column if not exists card_id uuid;
update public.post_list_students s set card_id = l.card_id
from public.post_month_lists l
where s.card_id is null and l.class_id = s.class_id and l.month = s.month;
alter table public.post_list_students alter column card_id set not null;

do $$
begin
  if exists (select 1 from pg_constraint where conname = 'post_list_students_class_id_month_fkey') then
    alter table public.post_list_students drop constraint post_list_students_class_id_month_fkey;
  end if;
  if not exists (select 1 from pg_constraint k join pg_attribute a on a.attrelid = k.conrelid and a.attnum = any (k.conkey)
                 where k.conrelid = 'public.post_month_lists'::regclass and k.contype = 'p' and a.attname = 'card_id') then
    alter table public.post_month_lists drop constraint post_month_lists_pkey;
    alter table public.post_month_lists add primary key (card_id, month);
  end if;
  if not exists (select 1 from pg_constraint k join pg_attribute a on a.attrelid = k.conrelid and a.attnum = any (k.conkey)
                 where k.conrelid = 'public.post_list_students'::regclass and k.contype = 'p' and a.attname = 'card_id') then
    alter table public.post_list_students drop constraint post_list_students_pkey;
    alter table public.post_list_students add primary key (card_id, month, student_key);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'post_list_students_card_month_fkey') then
    alter table public.post_list_students add constraint post_list_students_card_month_fkey
      foreign key (card_id, month) references public.post_month_lists (card_id, month) on delete cascade;
  end if;
  -- The class on a list row is always its card's class (null for a specials card).
  if not exists (select 1 from pg_constraint where conname = 'post_month_lists_card_class_fkey') then
    alter table public.post_month_lists add constraint post_month_lists_card_class_fkey
      foreign key (card_id, class_id) references public.post_cards (id, class_id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'post_list_students_card_class_fkey') then
    alter table public.post_list_students add constraint post_list_students_card_class_fkey
      foreign key (card_id, class_id) references public.post_cards (id, class_id);
  end if;
end $$;

alter table public.post_month_lists alter column class_id drop not null;
alter table public.post_list_students alter column class_id drop not null;
create index if not exists post_list_students_class_month_idx on public.post_list_students (class_id, month);

-- -----------------------------------------------------------------------------
-- 3. Drafts, staged uploads and reviewed rows (private: only the functions below read them)
-- -----------------------------------------------------------------------------
create table if not exists public.post_drafts (
  id         uuid primary key default gen_random_uuid(),
  batch_id   uuid not null references public.batches (id) on delete cascade,
  month      date not null check (extract(day from month) = 1),
  kind       text not null default 'main' check (kind in ('main', 'top_up')),
  revision   integer not null default 0 check (revision >= 0),
  state      text not null default 'open' check (state in ('open', 'released', 'discarded')),
  round_id   uuid unique references public.post_rounds (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists post_drafts_open_unique on public.post_drafts (batch_id, month) where state = 'open';
create index if not exists post_drafts_state_idx on public.post_drafts (batch_id, month, state);

create table if not exists public.post_uploads (
  id               uuid primary key default gen_random_uuid(),
  draft_id         uuid not null references public.post_drafts (id) on delete cascade,
  card_id          uuid not null references public.post_cards (id) on delete cascade,
  file_name        text not null default '' check (char_length(file_name) <= 200),
  -- [{k, source_row, source: {six columns + stable_key}, suggest: {...}}], keys made unique on staging.
  rows             jsonb not null check (jsonb_typeof(rows) = 'array' and jsonb_array_length(rows) between 1 and 5000),
  created_by       uuid not null references public.profiles (id) on delete cascade,
  created_at       timestamptz not null default now(),
  expires_at       timestamptz not null default now() + interval '1 day',
  applied_revision integer
);
create index if not exists post_uploads_draft_idx on public.post_uploads (draft_id, card_id);

create table if not exists public.post_draft_rows (
  id            uuid primary key default gen_random_uuid(),
  draft_id      uuid not null references public.post_drafts (id) on delete cascade,
  card_id       uuid not null references public.post_cards (id) on delete cascade,
  -- id:<Student ID> when the file has one, else np:<name>|<mobile digits>; #2, #3 for repeats in one file.
  source_key    text not null check (char_length(source_key) between 2 and 300),
  source_row    integer not null default 0,
  source        jsonb not null,
  -- The learner this row posts to. Rows on two cards share it once someone confirms they are one learner.
  recipient_key text not null check (char_length(recipient_key) between 2 and 300),
  household     text check (household is null or char_length(household) between 1 and 100),
  hold_reason   text check (hold_reason is null or char_length(trim(hold_reason)) between 1 and 200),
  display_name  text not null check (char_length(trim(display_name)) between 1 and 150),
  address       text not null default '' check (char_length(address) <= 500),
  city          text not null default '' check (char_length(city) <= 100),
  phone1        text check (phone1 is null or phone1 ~ '^0[0-9]{9}$'),
  phone2        text check (phone2 is null or phone2 ~ '^0[0-9]{9}$'),
  content_month date check (content_month is null or extract(day from content_month) = 1),
  sets          integer not null default 1 check (sets between 1 and 10),
  new_student   boolean not null default false,
  issues        text[] not null default '{}',
  address_ok    boolean not null default false,
  -- Someone changed a reviewed value by hand; a replacement that touches the row shows a conflict.
  edited        boolean not null default false,
  confirmed_by  uuid references public.profiles (id) on delete set null,
  confirmed_at  timestamptz,
  updated_at    timestamptz not null default now(),
  unique (draft_id, card_id, source_key)
);
create index if not exists post_draft_rows_draft_idx on public.post_draft_rows (draft_id, card_id);
create index if not exists post_draft_rows_recipient_idx on public.post_draft_rows (draft_id, recipient_key);

alter table public.post_cards      enable row level security;
alter table public.post_drafts     enable row level security;
alter table public.post_uploads    enable row level security;
alter table public.post_draft_rows enable row level security;
revoke all on table public.post_drafts, public.post_uploads, public.post_draft_rows from anon, authenticated;
revoke all on table public.post_cards from anon, authenticated;
grant select on table public.post_cards to authenticated;
drop policy if exists "post_cards: post read" on public.post_cards;
create policy "post_cards: post read" on public.post_cards for select to authenticated
  using ((select public.has_page('post')));

-- -----------------------------------------------------------------------------
-- 4. Cards
-- -----------------------------------------------------------------------------
create or replace function public.post_card_save(
  p_id uuid, p_batch uuid, p_class uuid, p_name text, p_code text, p_ref_pattern text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  code_ text := nullif(upper(trim(coalesce(p_code, ''))), '');
  old public.post_cards;
  cid uuid;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to change Speed Post cards.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.batches where id = p_batch) then
    raise exception 'Batch not found.' using errcode = 'P0001';
  end if;
  if p_class is not null and not exists (select 1 from public.fee_classes where id = p_class and batch_id = p_batch) then
    raise exception 'Choose a class from this batch.' using errcode = 'P0001';
  end if;
  if code_ is not null and code_ !~ '^[A-Z0-9][A-Z0-9.]{0,19}$' then
    raise exception 'Use up to 20 letters, digits or dots for the code.' using errcode = 'P0001';
  end if;
  if code_ is not null and exists (select 1 from public.post_cards
                                    where batch_id = p_batch and code = code_ and id is distinct from p_id) then
    raise exception 'Another card in this batch uses the code %.', code_ using errcode = 'P0001';
  end if;

  if p_id is null then
    insert into public.post_cards (batch_id, class_id, name, code, ref_pattern, created_by)
    values (p_batch, p_class, left(trim(p_name), 120), code_, nullif(trim(coalesce(p_ref_pattern, '')), ''), (select auth.uid()))
    returning id into cid;
  else
    select * into old from public.post_cards where id = p_id and batch_id = p_batch for update;
    if old.id is null then
      raise exception 'Card not found.' using errcode = 'P0001';
    end if;
    if old.is_default and p_class is distinct from old.class_id then
      raise exception 'A class''s main card stays with its class.' using errcode = 'P0001';
    end if;
    update public.post_cards set
      class_id = p_class, name = left(trim(p_name), 120), code = code_,
      ref_pattern = nullif(trim(coalesce(p_ref_pattern, '')), '')
    where id = p_id;
    cid := p_id;
  end if;
  perform public.write_activity('post.card_saved', 'post_card', cid::text, null,
    'Saved the Speed Post card ' || left(trim(p_name), 120), jsonb_build_object('batch_id', p_batch, 'class_id', p_class));
  return cid;
end;
$$;

create or replace function public.post_card_archive(p_id uuid, p_archived boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to change Speed Post cards.' using errcode = '42501';
  end if;
  update public.post_cards set archived_at = case when p_archived then coalesce(archived_at, now()) end where id = p_id;
  if not found then
    raise exception 'Card not found.' using errcode = 'P0001';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Drafts
-- -----------------------------------------------------------------------------
create or replace function public.post_draft_open(p_batch uuid, p_month date, p_kind text default 'main')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  m date := date_trunc('month', p_month)::date;
  did uuid;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to prepare Speed Post.' using errcode = '42501';
  end if;
  if m is null or not exists (select 1 from public.batches where id = p_batch) then
    raise exception 'Choose a batch and month.' using errcode = 'P0001';
  end if;
  if p_kind not in ('main', 'top_up') then
    raise exception 'Unknown round type.' using errcode = 'P0001';
  end if;
  select id into did from public.post_drafts where batch_id = p_batch and month = m and state = 'open';
  if did is null then
    insert into public.post_drafts (batch_id, month, kind, created_by)
    values (p_batch, m, p_kind, (select auth.uid()))
    on conflict (batch_id, month) where state = 'open' do nothing
    returning id into did;
    if did is null then
      select id into did from public.post_drafts where batch_id = p_batch and month = m and state = 'open';
    end if;
  end if;
  return did;
end;
$$;

-- An open draft, locked, after the access check. Shared by the writers below.
create or replace function public.post_draft_lock(p_draft uuid)
returns public.post_drafts
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.post_drafts;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to prepare Speed Post.' using errcode = '42501';
  end if;
  select * into d from public.post_drafts where id = p_draft for update;
  if d.id is null then
    raise exception 'Draft not found.' using errcode = 'P0001';
  end if;
  if d.state <> 'open' then
    raise exception 'This draft is already released or closed.' using errcode = 'P0001';
  end if;
  return d;
end;
$$;

-- Stage one card's list. Rows come from the browser's reader (lib/post/roster.ts).
create or replace function public.post_draft_stage(p_draft uuid, p_card uuid, p_file_name text, p_rows jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.post_drafts;
  uid uuid := (select auth.uid());
  staged jsonb;
  upid uuid;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to prepare Speed Post.' using errcode = '42501';
  end if;
  select * into d from public.post_drafts where id = p_draft;
  if d.id is null or d.state <> 'open' then
    raise exception 'Open the month''s draft first.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.post_cards where id = p_card and batch_id = d.batch_id and archived_at is null) then
    raise exception 'This card is not in the draft''s batch.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 or jsonb_array_length(p_rows) > 5000 then
    raise exception 'The list needs 1 to 5,000 rows.' using errcode = 'P0001';
  end if;

  with src as (
    select ord,
      jsonb_build_object(
        'name', left(trim(coalesce(r ->> 'name', '')), 150),
        'address', left(trim(coalesce(r ->> 'address', '')), 500),
        'city', left(trim(coalesce(r ->> 'city', '')), 100),
        'mobile1', left(trim(coalesce(r ->> 'mobile1', '')), 40),
        'mobile2', left(trim(coalesce(r ->> 'mobile2', '')), 40),
        'description', left(trim(coalesce(r ->> 'description', '')), 100),
        'stable_key', left(trim(coalesce(r ->> 'stable_key', '')), 100)) as source,
      jsonb_build_object(
        'display_name', left(coalesce(nullif(trim(r ->> 'display_name'), ''), nullif(trim(r ->> 'name'), ''), '?'), 150),
        'phone1', case when coalesce(r ->> 'phone1', '') ~ '^0[0-9]{9}$' then r ->> 'phone1' end,
        'phone2', case when coalesce(r ->> 'phone2', '') ~ '^0[0-9]{9}$' then r ->> 'phone2' end,
        'content_month', case when coalesce(r ->> 'content_month', '') ~ '^[0-9]{4}-[0-9]{2}$' then r ->> 'content_month' end,
        'sets', case when coalesce(r ->> 'sets', '') ~ '^[0-9]{1,2}$' and (r ->> 'sets')::int between 1 and 10 then (r ->> 'sets')::int else 1 end,
        'new_student', coalesce((r ->> 'new_student')::boolean, false),
        'issues', coalesce(r -> 'issues', '[]'::jsonb)) as suggest,
      coalesce((r ->> 'source_row')::int, ord::int) as source_row
    from jsonb_array_elements(p_rows) with ordinality as x(r, ord)
    where trim(coalesce(r ->> 'name', '')) <> ''
  ), keyed as (
    select *,
      case when source ->> 'stable_key' <> '' then 'id:' || lower(source ->> 'stable_key')
           else 'np:' || lower(regexp_replace(source ->> 'name', '\s+', ' ', 'g')) || '|' || regexp_replace(source ->> 'mobile1', '\D', '', 'g')
      end as base
    from src
  )
  select jsonb_agg(jsonb_build_object(
           'k', left(base, 290) || case when n > 1 then '#' || n else '' end,
           'source_row', source_row, 'source', source, 'suggest', suggest) order by source_row)
  into staged
  from (select *, row_number() over (partition by base order by source_row) as n from keyed) z;

  if staged is null then
    raise exception 'No rows with a name on this list.' using errcode = 'P0001';
  end if;

  -- One staged file per person and card; old ones go.
  delete from public.post_uploads
   where (draft_id = p_draft and card_id = p_card and created_by = uid and applied_revision is null)
      or expires_at < now();
  insert into public.post_uploads (draft_id, card_id, file_name, rows, created_by)
  values (p_draft, p_card, left(coalesce(trim(p_file_name), ''), 200), staged, uid)
  returning id into upid;
  return upid;
end;
$$;

-- The staged upload, checked to belong to this draft and to the caller.
create or replace function public.post_upload_get(p_draft uuid, p_upload uuid)
returns public.post_uploads
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  u public.post_uploads;
begin
  select * into u from public.post_uploads
   where id = p_upload and draft_id = p_draft and created_by = (select auth.uid());
  if u.id is null then
    raise exception 'This upload is not yours or has expired. Choose the file again.' using errcode = 'P0001';
  end if;
  if u.applied_revision is null and u.expires_at < now() then
    raise exception 'This upload has expired. Choose the file again.' using errcode = 'P0001';
  end if;
  return u;
end;
$$;

-- Added, changed, removed and unchanged rows against the card's current draft rows.
create or replace function public.post_draft_review(p_draft uuid, p_upload uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  u public.post_uploads;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to prepare Speed Post.' using errcode = '42501';
  end if;
  u := public.post_upload_get(p_draft, p_upload);
  return (
    with up as (
      select x ->> 'k' as k, (x ->> 'source_row')::int as source_row, x -> 'source' as source
      from jsonb_array_elements(u.rows) x
    ), cur as (
      select * from public.post_draft_rows where draft_id = p_draft and card_id = u.card_id
    ), changed as (
      select c.id, up.k, up.source_row, up.source ->> 'name' as name,
        array(select f from jsonb_object_keys(up.source) f where up.source -> f is distinct from c.source -> f) as fields,
        c.edited or c.hold_reason is not null or c.household is not null
          or (c.address_ok and (up.source ->> 'address' is distinct from c.source ->> 'address'
                                or up.source ->> 'city' is distinct from c.source ->> 'city')) as conflict
      from up join cur c on c.source_key = up.k
      where up.source is distinct from c.source
    ), removed as (
      select c.id, c.source_key as k, c.source_row, c.display_name as name,
        c.edited or c.hold_reason is not null or c.household is not null as conflict
      from cur c where not exists (select 1 from up where up.k = c.source_key)
    )
    select jsonb_build_object(
      'card_id', u.card_id,
      'file_name', u.file_name,
      'revision', (select revision from public.post_drafts where id = p_draft),
      'added', coalesce((select jsonb_agg(jsonb_build_object('key', up.k, 'source_row', up.source_row, 'name', up.source ->> 'name',
                                  -- Same learner on another card of this draft? A person decides.
                                  'match', exists (select 1 from public.post_draft_rows o
                                                    where o.draft_id = p_draft and o.card_id <> u.card_id and o.source_key = up.k))
                                order by up.source_row)
                         from up where not exists (select 1 from cur c where c.source_key = up.k)), '[]'::jsonb),
      'changed', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'key', k, 'source_row', source_row, 'name', name,
                                  'fields', to_jsonb(fields), 'conflict', conflict) order by source_row) from changed), '[]'::jsonb),
      'removed', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'key', k, 'source_row', source_row, 'name', name,
                                  'conflict', conflict) order by source_row) from removed), '[]'::jsonb),
      'unchanged', (select count(*) from up join cur c on c.source_key = up.k and up.source = c.source),
      'conflicts', coalesce((select jsonb_agg(x) from (
          select jsonb_build_object('id', id, 'key', k, 'name', name, 'kind', 'changed') as x from changed where conflict
          union all
          select jsonb_build_object('id', id, 'key', k, 'name', name, 'kind', 'removed') from removed where conflict) z), '[]'::jsonb)
    )
  );
end;
$$;

-- Apply a reviewed upload to its card in one step. A repeat of a finished apply changes nothing;
-- a draft that moved on since the review is refused with 40001.
create or replace function public.post_draft_apply(p_draft uuid, p_upload uuid, p_revision integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.post_drafts;
  u public.post_uploads;
  card public.post_cards;
  n_added integer;
  n_changed integer;
  n_removed integer;
  n integer;
begin
  d := public.post_draft_lock(p_draft);
  u := public.post_upload_get(p_draft, p_upload);
  if u.applied_revision is not null then
    return jsonb_build_object('revision', d.revision, 'added', 0, 'changed', 0, 'removed', 0, 'repeat', true);
  end if;
  if d.revision <> p_revision then
    raise exception 'This draft changed since you reviewed the file. Review it again.' using errcode = '40001';
  end if;
  select * into card from public.post_cards where id = u.card_id and batch_id = d.batch_id and archived_at is null;
  if card.id is null then
    raise exception 'This card is not in the draft''s batch.' using errcode = 'P0001';
  end if;

  create temporary table if not exists pg_temp.post_up (
    k text, source_row integer, source jsonb, suggest jsonb
  ) on commit drop;
  truncate pg_temp.post_up;
  insert into pg_temp.post_up
  select x ->> 'k', (x ->> 'source_row')::int, x -> 'source', x -> 'suggest' from jsonb_array_elements(u.rows) x;

  delete from public.post_draft_rows r
   where r.draft_id = p_draft and r.card_id = card.id
     and not exists (select 1 from pg_temp.post_up x where x.k = r.source_key);
  get diagnostics n_removed = row_count;

  -- Reviewed values follow the file only where the file's own value changed.
  update public.post_draft_rows r set
    source = x.source,
    source_row = x.source_row,
    display_name = case when r.source ->> 'name' is distinct from x.source ->> 'name'
                        then x.suggest ->> 'display_name' else r.display_name end,
    address = case when r.source ->> 'address' is distinct from x.source ->> 'address'
                     or r.source ->> 'city' is distinct from x.source ->> 'city'
                   then x.source ->> 'address' else r.address end,
    city = case when r.source ->> 'address' is distinct from x.source ->> 'address'
                  or r.source ->> 'city' is distinct from x.source ->> 'city'
                then x.source ->> 'city' else r.city end,
    address_ok = case when r.source ->> 'address' is distinct from x.source ->> 'address'
                        or r.source ->> 'city' is distinct from x.source ->> 'city'
                      then false else r.address_ok end,
    phone1 = case when r.source ->> 'mobile1' is distinct from x.source ->> 'mobile1' then x.suggest ->> 'phone1' else r.phone1 end,
    phone2 = case when r.source ->> 'mobile2' is distinct from x.source ->> 'mobile2' then x.suggest ->> 'phone2' else r.phone2 end,
    content_month = case when r.source ->> 'description' is distinct from x.source ->> 'description'
                         then (x.suggest ->> 'content_month' || '-01')::date else r.content_month end,
    sets = case when r.source ->> 'description' is distinct from x.source ->> 'description'
                then (x.suggest ->> 'sets')::int else r.sets end,
    new_student = case when r.source ->> 'description' is distinct from x.source ->> 'description'
                       then (x.suggest ->> 'new_student')::boolean else r.new_student end,
    issues = array(select jsonb_array_elements_text(x.suggest -> 'issues')),
    updated_at = now()
  from pg_temp.post_up x
  where r.draft_id = p_draft and r.card_id = card.id and r.source_key = x.k and r.source is distinct from x.source;
  get diagnostics n_changed = row_count;

  insert into public.post_draft_rows (
    draft_id, card_id, source_key, source_row, source, recipient_key, display_name, address, city,
    phone1, phone2, content_month, sets, new_student, issues)
  select p_draft, card.id, x.k, x.source_row, x.source,
    case when x.source ->> 'stable_key' <> '' then 'id:' || lower(x.source ->> 'stable_key') else 'row:' || gen_random_uuid() end,
    x.suggest ->> 'display_name', x.source ->> 'address', x.source ->> 'city',
    x.suggest ->> 'phone1', x.suggest ->> 'phone2', (x.suggest ->> 'content_month' || '-01')::date,
    (x.suggest ->> 'sets')::int, (x.suggest ->> 'new_student')::boolean,
    array(select jsonb_array_elements_text(x.suggest -> 'issues'))
  from pg_temp.post_up x
  where not exists (select 1 from public.post_draft_rows r where r.draft_id = p_draft and r.card_id = card.id and r.source_key = x.k);
  get diagnostics n_added = row_count;

  -- The card's monthly list (read by Tute stock and the class totals) follows the draft.
  insert into public.post_month_lists as l (card_id, class_id, month, file_name, uploaded_by, uploaded_at)
  values (card.id, card.class_id, d.month, u.file_name, (select auth.uid()), now())
  on conflict (card_id, month) do update set
    file_name = excluded.file_name, uploaded_by = excluded.uploaded_by, uploaded_at = excluded.uploaded_at;
  delete from public.post_list_students where card_id = card.id and month = d.month;
  insert into public.post_list_students (card_id, class_id, month, student_key, full_name, whatsapp)
  select distinct on (r.recipient_key) card.id, card.class_id, d.month, r.recipient_key, r.display_name,
    case when r.phone1 is not null then '94' || substr(r.phone1, 2) end
  from public.post_draft_rows r
  where r.draft_id = p_draft and r.card_id = card.id
  order by r.recipient_key, r.source_row;
  get diagnostics n = row_count;

  update public.post_drafts set revision = revision + 1, updated_at = now() where id = p_draft
  returning revision into d.revision;
  update public.post_uploads set applied_revision = d.revision where id = p_upload;

  perform public.write_activity('post.list_uploaded', 'post_card', card.id::text, null,
    'Replaced the ' || public.month_name(d.month) || ' Speed Post list for ' || card.name || ': ' || n || ' students',
    jsonb_build_object('draft_id', p_draft, 'card_id', card.id, 'added', n_added, 'changed', n_changed, 'removed', n_removed));
  return jsonb_build_object('revision', d.revision, 'added', n_added, 'changed', n_changed, 'removed', n_removed, 'repeat', false);
end;
$$;

-- Fix one row: reviewed values, confirm the address, or hold it with a reason. Returns the new revision.
create or replace function public.post_draft_row_save(p_row uuid, p_values jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.post_draft_rows;
  d public.post_drafts;
  v jsonb := coalesce(p_values, '{}'::jsonb);
  addr text;
  ok boolean;
begin
  select * into r from public.post_draft_rows where id = p_row;
  if r.id is null then
    if not public.has_page('post', true) then
      raise exception 'You are not allowed to prepare Speed Post.' using errcode = '42501';
    end if;
    raise exception 'Row not found.' using errcode = 'P0001';
  end if;
  d := public.post_draft_lock(r.draft_id);
  addr := case when v ? 'address' then left(trim(v ->> 'address'), 500) else r.address end;
  -- Confirmed only with an address; changing the address without confirming it asks again.
  ok := trim(addr) <> '' and case when v ? 'address_ok' then (v ->> 'address_ok')::boolean
                                  when v ? 'address' or v ? 'city' then false
                                  else r.address_ok end;

  update public.post_draft_rows set
    display_name = case when v ? 'display_name' then left(trim(v ->> 'display_name'), 150) else display_name end,
    address = addr,
    city = case when v ? 'city' then left(trim(v ->> 'city'), 100) else city end,
    phone1 = case when v ? 'phone1' then nullif(trim(v ->> 'phone1'), '') else phone1 end,
    phone2 = case when v ? 'phone2' then nullif(trim(v ->> 'phone2'), '') else phone2 end,
    content_month = case when v ? 'content_month' then (nullif(v ->> 'content_month', '') || '-01')::date else content_month end,
    sets = case when v ? 'sets' then (v ->> 'sets')::int else sets end,
    new_student = case when v ? 'new_student' then (v ->> 'new_student')::boolean else new_student end,
    hold_reason = case when v ? 'hold_reason' then nullif(trim(v ->> 'hold_reason'), '') else hold_reason end,
    edited = edited or v ?| array['display_name', 'address', 'city', 'phone1', 'phone2', 'content_month', 'sets', 'new_student'],
    address_ok = ok,
    confirmed_by = case when ok and not r.address_ok then (select auth.uid()) when not ok then null else confirmed_by end,
    confirmed_at = case when ok and not r.address_ok then now() when not ok then null else confirmed_at end,
    updated_at = now()
  where id = p_row;

  update public.post_drafts set revision = revision + 1, updated_at = now() where id = r.draft_id
  returning revision into d.revision;
  return d.revision;
end;
$$;

-- Confirm the chosen rows' addresses in one go; rows without an address are skipped.
create or replace function public.post_draft_rows_confirm(p_draft uuid, p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  perform public.post_draft_lock(p_draft);
  if coalesce(array_length(p_ids, 1), 0) > 5000 then
    raise exception 'Confirm at most 5,000 rows at once.' using errcode = 'P0001';
  end if;
  update public.post_draft_rows set address_ok = true, confirmed_by = (select auth.uid()), confirmed_at = now(), updated_at = now()
   where draft_id = p_draft and id = any (p_ids) and not address_ok and trim(address) <> '';
  get diagnostics n = row_count;
  if n > 0 then
    update public.post_drafts set revision = revision + 1, updated_at = now() where id = p_draft;
  end if;
  return n;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. The old list functions write the default card; pilot work under review is protected
-- -----------------------------------------------------------------------------
create or replace function public.post_list_guard(p_card uuid, p_month date)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.post_drafts d
              join public.batches b on b.id = d.batch_id and b.post_pilot
              join public.post_draft_rows r on r.draft_id = d.id and r.card_id = p_card
             where d.month = p_month and d.state = 'open') then
    raise exception 'This list is being reviewed in Prepare post. Replace it there.' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function public.post_list_replace(p_class uuid, p_month date, p_file_name text, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  m date := date_trunc('month', p_month)::date;
  c record;
  card uuid;
  n integer;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to upload Speed Post lists.' using errcode = '42501';
  end if;
  if m is null then
    raise exception 'Choose a month.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 or jsonb_array_length(p_rows) > 5000 then
    raise exception 'The list needs 1 to 5,000 students.' using errcode = 'P0001';
  end if;
  select id, name into c from public.fee_classes where id = p_class;
  if c.id is null then
    raise exception 'Class not found.' using errcode = 'P0001';
  end if;
  card := public.post_default_card(p_class);
  perform public.post_list_guard(card, m);

  insert into public.post_month_lists as l (card_id, class_id, month, file_name, uploaded_by, uploaded_at)
  values (card, p_class, m, left(coalesce(trim(p_file_name), ''), 200), (select auth.uid()), now())
  on conflict (card_id, month) do update set
    file_name = excluded.file_name, uploaded_by = excluded.uploaded_by, uploaded_at = excluded.uploaded_at;

  delete from public.post_list_students where card_id = card and month = m;
  insert into public.post_list_students (card_id, class_id, month, student_key, full_name, whatsapp)
  select distinct on (k) card, p_class, m, k,
         left(coalesce(nullif(trim(r ->> 'full_name'), ''), '?'), 150),
         case when coalesce(r ->> 'whatsapp', '') ~ '^[0-9]{9,15}$' then r ->> 'whatsapp' end
  from (select value as r, left(trim(coalesce(value ->> 'student_key', '')), 200) as k
        from jsonb_array_elements(p_rows)) x
  where char_length(k) >= 2
  order by k;
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'No students with a name and contact on this list.' using errcode = 'P0001';
  end if;

  perform public.post_addresses_save(p_rows);

  perform public.write_activity('post.list_uploaded', 'fee_class', p_class::text, null,
    'Uploaded the ' || public.month_name(m) || ' Speed Post list for ' || c.name || ': ' || n || ' students',
    jsonb_build_object('class_id', p_class, 'month', m, 'students', n));
  return n;
end;
$$;

create or replace function public.post_list_delete(p_class uuid, p_month date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m date := date_trunc('month', p_month)::date;
  card uuid;
  cname text;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to delete Speed Post lists.' using errcode = '42501';
  end if;
  select id into card from public.post_cards where class_id = p_class and is_default;
  perform public.post_list_guard(card, m);
  delete from public.post_month_lists where card_id = card and month = m;
  if found then
    select name into cname from public.fee_classes where id = p_class;
    perform public.write_activity('post.list_deleted', 'fee_class', p_class::text, null,
      'Deleted the ' || public.month_name(m) || ' Speed Post list for ' || coalesce(cname, '?'),
      jsonb_build_object('class_id', p_class, 'month', m));
  end if;
end;
$$;

-- One row per class; a student on two of the class's cards counts once.
create or replace function public.post_lists(p_batch uuid, p_month date)
returns table (
  class_id uuid, class_name text, is_active boolean, file_name text, uploaded_at timestamptz,
  students integer, with_address integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  m date := date_trunc('month', p_month)::date;
begin
  if not public.has_page('post') then
    raise exception 'You are not allowed to see Speed Post lists.' using errcode = '42501';
  end if;
  return query
  select fc.id, fc.name, fc.is_active, l.file_name, l.uploaded_at,
    (select count(distinct s.student_key)::integer from public.post_list_students s where s.class_id = fc.id and s.month = m),
    (select count(distinct s.student_key)::integer from public.post_list_students s
       join public.student_addresses a on a.student_key = s.student_key
      where s.class_id = fc.id and s.month = m)
  from public.fee_classes fc
  left join lateral (
    select l.file_name, l.uploaded_at from public.post_month_lists l
     where l.class_id = fc.id and l.month = m
     order by l.uploaded_at desc limit 1
  ) l on true
  where fc.batch_id = p_batch and (fc.is_active or l.uploaded_at is not null)
  order by lower(fc.name);
end;
$$;

-- Tute stock's Online share: distinct students across the class's cards (specials cards have no class).
create or replace function public.tute_online_share(p_class uuid, p_month date)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  with post as (
    select max(month) as month from public.post_month_lists where class_id = p_class and month <= p_month
  ), latest as (
    select max(month) as month from public.fee_month_students where class_id = p_class and month <= p_month
  )
  select case
    when post.month is not null then (
      select least(1::numeric, x.n::numeric / greatest(coalesce(public.class_paid_count(p_class, post.month), x.n), 1))
      from (select count(distinct s.student_key)::integer as n from public.post_list_students s
            where s.class_id = p_class and s.month = post.month) x)
    when fc.mode = 'online' then 1::numeric
    when fc.mode = 'physical' then 0::numeric
    else coalesce(
      (select avg(case when s.institute ilike '%online%' then 1 else 0 end)::numeric
       from public.fee_month_students s, latest
       where s.class_id = p_class and s.month = latest.month),
      0)
  end
  from public.fee_classes fc, post
  where fc.id = p_class;
$$;

-- -----------------------------------------------------------------------------
-- 7. Old lists, drafts and staged files go after 18 months (staged files after a day)
-- -----------------------------------------------------------------------------
create or replace function public.post_addresses_cleanup()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  delete from public.post_uploads where expires_at < now();
  delete from public.post_drafts where month < (now() - interval '18 months')::date;
  delete from public.post_month_lists where month < (now() - interval '18 months')::date;
  delete from public.student_addresses a
   where a.updated_at < now() - interval '18 months'
     and not exists (select 1 from public.post_parcel_items pi
                     join public.post_parcels pp on pp.id = pi.parcel_id
                     join public.post_rounds r on r.id = pp.round_id
                     where pi.student_key = a.student_key and r.created_at > now() - interval '18 months')
     and not exists (select 1 from public.post_list_students s where s.student_key = a.student_key);
  get diagnostics n = row_count;
  return n;
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. Grants
-- -----------------------------------------------------------------------------
revoke all on function public.post_default_card(uuid) from public, anon, authenticated;
revoke all on function public.post_draft_lock(uuid) from public, anon, authenticated;
revoke all on function public.post_upload_get(uuid, uuid) from public, anon, authenticated;
revoke all on function public.post_list_guard(uuid, date) from public, anon, authenticated;
revoke all on function public.post_card_save(uuid, uuid, uuid, text, text, text) from public, anon;
revoke all on function public.post_card_archive(uuid, boolean) from public, anon;
revoke all on function public.post_draft_open(uuid, date, text) from public, anon;
revoke all on function public.post_draft_stage(uuid, uuid, text, jsonb) from public, anon;
revoke all on function public.post_draft_review(uuid, uuid) from public, anon;
revoke all on function public.post_draft_apply(uuid, uuid, integer) from public, anon;
revoke all on function public.post_draft_row_save(uuid, jsonb) from public, anon;
revoke all on function public.post_draft_rows_confirm(uuid, uuid[]) from public, anon;
grant execute on function public.post_card_save(uuid, uuid, uuid, text, text, text) to authenticated;
grant execute on function public.post_card_archive(uuid, boolean) to authenticated;
grant execute on function public.post_draft_open(uuid, date, text) to authenticated;
grant execute on function public.post_draft_stage(uuid, uuid, text, jsonb) to authenticated;
grant execute on function public.post_draft_review(uuid, uuid) to authenticated;
grant execute on function public.post_draft_apply(uuid, uuid, integer) to authenticated;
grant execute on function public.post_draft_row_save(uuid, jsonb) to authenticated;
grant execute on function public.post_draft_rows_confirm(uuid, uuid[]) to authenticated;
