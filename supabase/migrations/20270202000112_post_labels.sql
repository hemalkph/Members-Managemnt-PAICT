-- =============================================================================
-- Speed Post Label Studio (docs/SPEED_POST_SYSTEM_PLAN.md, "Label Studio").
-- Safe to run more than once.
--
--   Label revisions   Each parcel's label has a revision. A correction after release raises it, keeps the
--                     parcel and its tracking number, and makes the old printed label stale.
--   Printed, applied  Kept apart per parcel. Closing the print dialog changes neither.
--   post_label_jobs   One row per print: the exact parcel IDs and label revisions, in print order.
--                     Opening a job again checks access and whether any label changed since.
--   Layouts           Named layouts hold geometry and looks only, never names or addresses.
--   Tight fits        A logged "Approve tight fit" for one label's text at one cell size.
--   Hand over         A pilot round needs every live parcel to carry its current label.
-- =============================================================================

alter table public.post_parcels add column if not exists label_rev integer not null default 1;
alter table public.post_parcels add column if not exists printed_rev integer;
alter table public.post_parcels add column if not exists applied_rev integer;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'post_parcels_label_rev_check') then
    alter table public.post_parcels add constraint post_parcels_label_rev_check
      check (label_rev between 1 and 1000
             and (printed_rev is null or printed_rev between 1 and label_rev)
             and (applied_rev is null or applied_rev between 1 and label_rev));
  end if;
end $$;

-- Saved layouts. Only the keys the label renderer reads are allowed, so no personal data can be stored here.
create table if not exists public.post_label_layouts (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique check (char_length(trim(name)) between 1 and 60),
  layout     jsonb not null check (
               jsonb_typeof(layout) = 'object'
               and (layout - array['orientation', 'cols', 'rows', 'margin', 'gap', 'cutLines', 'showSlot', 'fontPt', 'fields']) = '{}'::jsonb
               and octet_length(layout::text) <= 2000),
  created_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

-- A label whose text was approved as a tight fit. The key is a hash of the text and the cell size, so any
-- edit or layout change needs a fresh look.
create table if not exists public.post_label_fits (
  batch_id    uuid not null references public.batches (id) on delete cascade,
  fit_key     text not null check (fit_key ~ '^[0-9a-f]{64}$'),
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz not null default now(),
  primary key (batch_id, fit_key)
);

create table if not exists public.post_label_jobs (
  id          uuid primary key default gen_random_uuid(),
  round_id    uuid not null references public.post_rounds (id) on delete cascade,
  request_id  uuid,
  scope       text not null check (scope in ('all', 'tray', 'specials', 'selected')),
  tray        integer,
  mode        text not null check (mode in ('separate', 'shared-specials', 'mixed')),
  layout      jsonb not null check (
                jsonb_typeof(layout) = 'object'
                and (layout - array['orientation', 'cols', 'rows', 'margin', 'gap', 'cutLines', 'showSlot', 'fontPt', 'fields']) = '{}'::jsonb
                and octet_length(layout::text) <= 2000),
  first_slot  integer not null check (first_slot between 1 and 96),
  dividers    boolean not null default false,
  reverse     boolean not null default false,
  sheets      integer not null check (sheets between 1 and 2000),
  parcel_ids  uuid[] not null check (cardinality(parcel_ids) between 1 and 5000),
  revisions   integer[] not null,
  reprint     boolean not null default false,
  reason      text check (reason is null or char_length(reason) <= 200),
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  printed_by  uuid references public.profiles (id) on delete set null,
  printed_at  timestamptz,
  check (cardinality(revisions) = cardinality(parcel_ids))
);
create unique index if not exists post_label_jobs_request_unique on public.post_label_jobs (request_id) where request_id is not null;
create index if not exists post_label_jobs_round_idx on public.post_label_jobs (round_id, created_at);

alter table public.post_label_layouts enable row level security;
alter table public.post_label_fits    enable row level security;
alter table public.post_label_jobs    enable row level security;
revoke all on public.post_label_layouts, public.post_label_fits, public.post_label_jobs from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- The draft's labels, one per parcel in tray and slot order. Built the same way the release
-- freezes them (names joined with " & ", the first row's address and phones, references joined).
-- -----------------------------------------------------------------------------
create or replace function public.post_draft_labels(p_draft uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  d record;
  out jsonb;
begin
  if not public.has_page('post') then
    raise exception 'You are not allowed to see Speed Post labels.' using errcode = '42501';
  end if;
  select id, batch_id, state into d from public.post_drafts where id = p_draft;
  if d.id is null then
    raise exception 'Draft not found.' using errcode = 'P0001';
  end if;

  with plan as materialized (
    select * from public.post_draft_plan(p_draft) where kind = 'item'
  ), prow as (
    select distinct i.parcel_key, r.id, r.recipient_key, r.source_row,
           coalesce(nullif(r.display_name, ''), r.source ->> 'name') as name,
           nullif(r.source ->> 'description', '') as ref, r.address, r.city, r.phone1, r.phone2
    from plan i
    join public.post_draft_rows r on r.draft_id = p_draft and r.hold_reason is null and r.recipient_key = i.recipient_key
  ), learner as (
    select distinct on (parcel_key, recipient_key) * from prow order by parcel_key, recipient_key, source_row, id
  ), lead_row as (
    select distinct on (parcel_key) * from prow order by parcel_key, source_row, id
  ), pk as (
    select parcel_key, min(tray) as tray, min(slot) as slot, bool_or(special) as special
    from plan group by parcel_key
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'key', pk.parcel_key,
           'row_id', f.id,
           'learners', (select count(*) from learner l where l.parcel_key = pk.parcel_key),
           'tray', pk.tray,
           'slot', pk.slot,
           'special', pk.special,
           'name', left((select string_agg(l.name, ' & ' order by l.source_row, l.id) from learner l where l.parcel_key = pk.parcel_key), 300),
           'address', coalesce(f.address, ''),
           'city', coalesce(f.city, ''),
           'phone1', f.phone1,
           'phone2', f.phone2,
           'ref', left(coalesce((select string_agg(distinct p.ref, ' / ') from prow p where p.parcel_key = pk.parcel_key), ''), 300)
         ) order by pk.tray, pk.slot), '[]'::jsonb)
    into out
  from pk join lead_row f on f.parcel_key = pk.parcel_key;

  return jsonb_build_object('batch_id', d.batch_id, 'state', d.state, 'labels', out);
end;
$$;

-- -----------------------------------------------------------------------------
-- A released round's labels: every live parcel in tray and slot order, with its label state.
-- One jsonb value, so no row limit can cut the list short.
-- -----------------------------------------------------------------------------
create or replace function public.post_round_labels(p_round uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  rd record;
  out jsonb;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to print Speed Post labels.' using errcode = '42501';
  end if;
  select id, batch_id, month, kind, status, draft_id into rd from public.post_rounds where id = p_round;
  if rd.id is null then
    raise exception 'Round not found.' using errcode = 'P0001';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'number', p.number, 'tray', p.tray, 'slot', p.slot,
           'special', p.handling = 'special',
           'name', p.full_name, 'address', p.address, 'city', p.city,
           'phone1', p.phone1, 'phone2', p.phone2, 'ref', p.reference,
           'status', p.status, 'label_rev', p.label_rev, 'printed_rev', p.printed_rev, 'applied_rev', p.applied_rev
         ) order by p.tray nulls last, p.slot, p.number), '[]'::jsonb)
    into out
  from public.post_parcels p
  where p.round_id = p_round and p.status <> 'void';

  return jsonb_build_object(
    'round', jsonb_build_object('id', rd.id, 'batch_id', rd.batch_id, 'month', to_char(rd.month, 'YYYY-MM'),
                                'kind', rd.kind, 'status', rd.status, 'pilot', rd.draft_id is not null),
    'count', jsonb_array_length(out),
    'parcels', out);
end;
$$;

-- -----------------------------------------------------------------------------
-- Print jobs
-- -----------------------------------------------------------------------------
create or replace function public.post_label_job_create(
  p_round uuid, p_scope text, p_tray integer, p_ids uuid[], p_mode text, p_layout jsonb,
  p_first_slot integer, p_dividers boolean, p_reverse boolean, p_sheets integer, p_reason text, p_request uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  rd record;
  ids uuid[];
  revs integer[];
  already integer;
  waiting integer;
  jid uuid;
  why text := nullif(left(trim(coalesce(p_reason, '')), 200), '');
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to print Speed Post labels.' using errcode = '42501';
  end if;
  if p_request is not null then
    select id into jid from public.post_label_jobs
     where request_id = p_request and round_id = p_round and created_by = (select auth.uid());
    if jid is not null then
      return jid;
    end if;
  end if;
  select id, status, draft_id into rd from public.post_rounds where id = p_round for share;
  if rd.id is null then
    raise exception 'Round not found.' using errcode = 'P0001';
  end if;
  if rd.draft_id is null then
    raise exception 'This round prints from the older label page.' using errcode = 'P0001';
  end if;
  if rd.status <> 'packing' then
    raise exception 'This round is no longer packing.' using errcode = 'P0001';
  end if;
  if p_scope not in ('all', 'tray', 'specials', 'selected') then
    raise exception 'Choose what to print.' using errcode = '22023';
  end if;

  if p_scope = 'tray' then
    select count(*) into waiting from public.post_parcels
     where round_id = p_round and tray = p_tray and status = 'planned';
    if waiting > 0 then
      raise exception 'This tray still has % parcel% to pack.', waiting, case when waiting = 1 then '' else 's' end
        using errcode = 'P0001';
    end if;
  end if;

  -- Only packed parcels print. "All" and "specials" take the trays that are fully packed.
  select coalesce(array_agg(p.id order by p.tray, p.slot), '{}'),
         coalesce(array_agg(p.label_rev order by p.tray, p.slot), '{}'),
         count(*) filter (where p.printed_rev = p.label_rev)
    into ids, revs, already
  from public.post_parcels p
  where p.round_id = p_round and p.status = 'packed' and p.tray is not null
    and case p_scope
          when 'all' then not exists (select 1 from public.post_parcels q
                                      where q.round_id = p_round and q.tray = p.tray and q.status = 'planned')
          when 'specials' then p.handling = 'special'
                           and not exists (select 1 from public.post_parcels q
                                           where q.round_id = p_round and q.tray = p.tray and q.status = 'planned')
          when 'tray' then p.tray = p_tray
          else p.id = any(coalesce(p_ids, '{}'))
        end;

  if p_scope = 'selected' and cardinality(ids) <> (select count(distinct x) from unnest(coalesce(p_ids, '{}')) x) then
    raise exception 'Some chosen parcels are not packed or are not in this round any more.' using errcode = '40001';
  end if;
  if cardinality(ids) = 0 then
    raise exception 'Nothing is ready to print yet. Pack a tray first.' using errcode = 'P0001';
  end if;
  if already > 0 and why is null then
    raise exception '% of these labels % printed before. Give a reason for the reprint.', already,
      case when already = 1 then 'was' else 'were' end using errcode = 'P0001';
  end if;

  insert into public.post_label_jobs
    (round_id, request_id, scope, tray, mode, layout, first_slot, dividers, reverse, sheets,
     parcel_ids, revisions, reprint, reason, created_by)
  values
    (p_round, p_request, p_scope, case when p_scope = 'tray' then p_tray end, p_mode, p_layout,
     p_first_slot, coalesce(p_dividers, false), coalesce(p_reverse, false), p_sheets,
     ids, revs, already > 0, why, (select auth.uid()))
  returning id into jid;

  perform public.write_activity('post.labels_prepared', 'post_round', p_round::text, null,
    'Prepared ' || cardinality(ids) || ' Speed Post label' || case when cardinality(ids) = 1 then '' else 's' end
      || ' on ' || p_sheets || ' sheet' || case when p_sheets = 1 then '' else 's' end,
    jsonb_build_object('job', jid, 'labels', cardinality(ids), 'sheets', p_sheets, 'scope', p_scope,
                       'mode', p_mode, 'reprint', already > 0));
  return jid;
end;
$$;

-- Private: the parcels a job prints, in print order, with whether each still matches.
create or replace function public.post_label_job_rows(p_job uuid)
returns table (n bigint, id uuid, rev integer, current_rev integer, status text, ok boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select u.n, u.id, u.rev, p.label_rev, p.status,
         p.id is not null and p.status = 'packed' and p.label_rev = u.rev and r.status = 'packing'
  from public.post_label_jobs j
  cross join lateral unnest(j.parcel_ids, j.revisions) with ordinality as u(id, rev, n)
  join public.post_rounds r on r.id = j.round_id
  left join public.post_parcels p on p.id = u.id and p.round_id = j.round_id
  where j.id = p_job
  order by u.n;
$$;

create or replace function public.post_label_job_get(p_job uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  j record;
  bad integer;
  out jsonb;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to print Speed Post labels.' using errcode = '42501';
  end if;
  select * into j from public.post_label_jobs where id = p_job;
  if j.id is null then
    raise exception 'Print job not found.' using errcode = 'P0001';
  end if;
  select count(*) filter (where not x.ok) into bad from public.post_label_job_rows(p_job) x;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'number', p.number, 'tray', p.tray, 'slot', p.slot, 'special', p.handling = 'special',
           'name', p.full_name, 'address', p.address, 'city', p.city, 'phone1', p.phone1, 'phone2', p.phone2,
           'ref', p.reference, 'status', p.status, 'label_rev', x.rev, 'current', x.ok
         ) order by x.n), '[]'::jsonb)
    into out
  from public.post_label_job_rows(p_job) x
  join public.post_parcels p on p.id = x.id;

  return jsonb_build_object(
    'job', jsonb_build_object('id', j.id, 'round_id', j.round_id, 'scope', j.scope, 'tray', j.tray, 'mode', j.mode,
                              'layout', j.layout, 'first_slot', j.first_slot, 'dividers', j.dividers, 'reverse', j.reverse,
                              'sheets', j.sheets, 'reprint', j.reprint, 'reason', j.reason,
                              'created_at', j.created_at, 'printed_at', j.printed_at),
    'stale', bad > 0,
    'stale_count', bad,
    'parcels', out);
end;
$$;

create or replace function public.post_label_job_printed(p_job uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  j record;
  bad integer;
  n integer;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to print Speed Post labels.' using errcode = '42501';
  end if;
  select * into j from public.post_label_jobs where id = p_job for update;
  if j.id is null then
    raise exception 'Print job not found.' using errcode = 'P0001';
  end if;
  perform 1 from public.post_parcels where id = any(j.parcel_ids) order by id for update;
  select count(*) filter (where not x.ok) into bad from public.post_label_job_rows(p_job) x;
  if bad > 0 then
    raise exception 'Labels changed since this preview. Make a fresh one and print that.' using errcode = '40001';
  end if;

  update public.post_parcels set printed_rev = label_rev
   where round_id = j.round_id and id = any(j.parcel_ids) and printed_rev is distinct from label_rev;
  get diagnostics n = row_count;
  if j.printed_at is null then
    update public.post_label_jobs set printed_at = now(), printed_by = (select auth.uid()) where id = p_job;
  end if;
  perform public.write_activity(case when j.reprint then 'post.labels_reprinted' else 'post.labels_printed' end,
    'post_round', j.round_id::text, null,
    case when j.reprint then 'Reprinted ' else 'Printed ' end || cardinality(j.parcel_ids) || ' Speed Post label'
      || case when cardinality(j.parcel_ids) = 1 then '' else 's' end,
    jsonb_build_object('job', p_job, 'labels', cardinality(j.parcel_ids), 'newly_printed', n, 'reason', j.reason));
  return n;
end;
$$;

create or replace function public.post_label_job_applied(p_job uuid, p_ids uuid[] default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  j record;
  bad integer;
  n integer;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to apply Speed Post labels.' using errcode = '42501';
  end if;
  select * into j from public.post_label_jobs where id = p_job for update;
  if j.id is null then
    raise exception 'Print job not found.' using errcode = 'P0001';
  end if;
  if j.printed_at is null then
    raise exception 'Confirm the sheets printed before marking labels applied.' using errcode = 'P0001';
  end if;
  perform 1 from public.post_parcels where id = any(j.parcel_ids) order by id for update;
  select count(*) filter (where not x.ok and (p_ids is null or x.id = any(p_ids))) into bad
    from public.post_label_job_rows(p_job) x;
  if bad > 0 then
    raise exception 'Some of these labels changed after printing. Print their current labels first.' using errcode = '40001';
  end if;

  update public.post_parcels set applied_rev = label_rev
   where round_id = j.round_id and id = any(j.parcel_ids) and (p_ids is null or id = any(p_ids))
     and printed_rev = label_rev and applied_rev is distinct from label_rev;
  get diagnostics n = row_count;
  perform public.write_activity('post.labels_applied', 'post_round', j.round_id::text, null,
    'Applied ' || n || ' Speed Post label' || case when n = 1 then '' else 's' end,
    jsonb_build_object('job', p_job, 'labels', n));
  return n;
end;
$$;

-- -----------------------------------------------------------------------------
-- Correct one released label. The parcel, its contents and its tracking number stay; the label
-- revision rises, so earlier prints are stale and the new label must be applied before hand over.
-- -----------------------------------------------------------------------------
create or replace function public.post_parcel_correct(p_parcel uuid, p_rev integer, p_values jsonb, p_address_book boolean default false)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  pr record;
  v_name text := left(trim(coalesce(p_values ->> 'name', '')), 300);
  v_address text := left(trim(coalesce(p_values ->> 'address', '')), 500);
  v_city text := left(trim(coalesce(p_values ->> 'city', '')), 100);
  v_phone1 text := nullif(trim(coalesce(p_values ->> 'phone1', '')), '');
  v_phone2 text := nullif(trim(coalesce(p_values ->> 'phone2', '')), '');
  v_ref text := left(trim(coalesce(p_values ->> 'ref', '')), 300);
  changed text[] := '{}';
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to correct Speed Post labels.' using errcode = '42501';
  end if;
  if v_name = '' or v_address = '' then
    raise exception 'A label needs a name and an address.' using errcode = '22023';
  end if;
  if (v_phone1 is not null and v_phone1 !~ '^0[0-9]{9}$') or (v_phone2 is not null and v_phone2 !~ '^0[0-9]{9}$') then
    raise exception 'Phone numbers are 10 digits starting with 0.' using errcode = '22023';
  end if;

  select p.*, r.status as round_status into pr
  from public.post_parcels p join public.post_rounds r on r.id = p.round_id
  where p.id = p_parcel for update of p;
  if pr.id is null then
    raise exception 'Parcel not found.' using errcode = 'P0001';
  end if;
  if pr.round_status <> 'packing' or pr.status not in ('planned', 'packed') then
    raise exception 'This parcel can''t be changed any more.' using errcode = 'P0001';
  end if;
  if pr.label_rev <> p_rev then
    raise exception 'Someone changed this label a moment ago. Check it again.' using errcode = '40001';
  end if;

  if v_name is distinct from pr.full_name then changed := array_append(changed, 'name'); end if;
  if v_address is distinct from pr.address then changed := array_append(changed, 'address'); end if;
  if v_city is distinct from pr.city then changed := array_append(changed, 'city'); end if;
  if v_phone1 is distinct from pr.phone1 or v_phone2 is distinct from pr.phone2 then changed := array_append(changed, 'phones'); end if;
  if v_ref is distinct from pr.reference then changed := array_append(changed, 'ref'); end if;

  if cardinality(changed) > 0 then
    update public.post_parcels
       set full_name = v_name, address = v_address, city = v_city, district = v_city,
           phone1 = v_phone1, phone2 = v_phone2, reference = v_ref,
           whatsapp = case when v_phone1 is not null then '94' || substr(v_phone1, 2) end,
           label_rev = label_rev + 1
     where id = p_parcel;
  end if;

  if coalesce(p_address_book, false) then
    insert into public.student_addresses as a (student_key, full_name, whatsapp, address, district, checked, checked_by, checked_at, updated_at)
    values (pr.student_key, left(v_name, 150), case when v_phone1 is not null then '94' || substr(v_phone1, 2) end,
            v_address, v_city, true, (select auth.uid()), now(), now())
    on conflict (student_key) do update set
      address = excluded.address, district = excluded.district,
      whatsapp = coalesce(excluded.whatsapp, a.whatsapp),
      checked = true, checked_by = excluded.checked_by, checked_at = now(), updated_at = now();
  end if;

  if cardinality(changed) > 0 or coalesce(p_address_book, false) then
    perform public.write_activity('post.label_corrected', 'post_parcel', p_parcel::text, null,
      'Corrected a Speed Post label' || case when coalesce(p_address_book, false) then ' and the address book' else '' end,
      jsonb_build_object('round', pr.round_id, 'fields', to_jsonb(changed), 'address_book', coalesce(p_address_book, false),
                         'label_rev', pr.label_rev + case when cardinality(changed) > 0 then 1 else 0 end));
  end if;
  return pr.label_rev + case when cardinality(changed) > 0 then 1 else 0 end;
end;
$$;

-- -----------------------------------------------------------------------------
-- Layouts and tight fits
-- -----------------------------------------------------------------------------
create or replace function public.post_label_layouts_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_page('post') then
    raise exception 'You are not allowed to see Speed Post labels.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'layout', layout) order by name)
                     from public.post_label_layouts), '[]'::jsonb);
end;
$$;

create or replace function public.post_label_layout_save(p_name text, p_layout jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  lid uuid;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to save label layouts.' using errcode = '42501';
  end if;
  insert into public.post_label_layouts (name, layout, created_by)
  values (trim(p_name), p_layout, (select auth.uid()))
  on conflict (name) do update set layout = excluded.layout, updated_at = now()
  returning id into lid;
  perform public.write_activity('post.label_layout_saved', 'post_label_layout', lid::text, null,
    'Saved the label layout ' || trim(p_name), jsonb_build_object('layout', p_layout));
  return lid;
end;
$$;

create or replace function public.post_label_layout_delete(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  nm text;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to delete label layouts.' using errcode = '42501';
  end if;
  delete from public.post_label_layouts where id = p_id returning name into nm;
  if nm is not null then
    perform public.write_activity('post.label_layout_deleted', 'post_label_layout', p_id::text, null,
      'Deleted the label layout ' || nm, '{}'::jsonb);
  end if;
end;
$$;

create or replace function public.post_label_fits_list(p_batch uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_page('post') then
    raise exception 'You are not allowed to see Speed Post labels.' using errcode = '42501';
  end if;
  return coalesce((select array_agg(fit_key order by fit_key) from public.post_label_fits where batch_id = p_batch), '{}');
end;
$$;

create or replace function public.post_label_fit_approve(p_batch uuid, p_key text, p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to approve label fits.' using errcode = '42501';
  end if;
  if coalesce(p_code, '') !~ '^[A-Z]{1,3}-[0-9]{3,6}$' then
    raise exception 'Unknown label code.' using errcode = '22023';
  end if;
  insert into public.post_label_fits (batch_id, fit_key, approved_by) values (p_batch, p_key, (select auth.uid()))
  on conflict do nothing;
  if found then
    perform public.write_activity('post.label_tight_fit', 'batch', p_batch::text, null,
      'Approved a tight fit for label ' || p_code, jsonb_build_object('code', p_code));
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Hand over: as in migration 110, and a pilot round's live parcels must carry their current label.
-- -----------------------------------------------------------------------------
create or replace function public.post_round_handover(p_round uuid, p_receipt_total numeric default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  rd record;
  missing integer;
  t record;
  have integer;
  posted integer;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to hand over rounds.' using errcode = '42501';
  end if;
  select id, status, month, draft_id into rd from public.post_rounds where id = p_round for update;
  if rd.id is null then
    raise exception 'Round not found.' using errcode = 'P0001';
  end if;
  if rd.status = 'handed_over' then
    -- Pressed twice, or the network retried: nothing more to do.
    return 0;
  end if;
  if rd.status <> 'packing' then
    raise exception 'This round was cancelled.' using errcode = 'P0001';
  end if;
  select count(*) into missing from public.post_parcels
   where round_id = p_round and status <> 'void' and (status <> 'packed' or tracking_no is null);
  if missing > 0 then
    raise exception '% parcel% still need packing or a tracking number.', missing,
      case when missing = 1 then '' else 's' end using errcode = 'P0001';
  end if;
  if rd.draft_id is not null then
    select count(*) into missing from public.post_parcels
     where round_id = p_round and status <> 'void' and applied_rev is distinct from label_rev;
    if missing > 0 then
      raise exception '% parcel% still need their current label applied.', missing,
        case when missing = 1 then '' else 's' end using errcode = 'P0001';
    end if;
  end if;

  for t in
    select pi.tute_id, ct.name, sum(pi.qty)::integer as n
    from public.post_parcel_items pi
    join public.post_parcels pp on pp.id = pi.parcel_id and pp.round_id = p_round
    join public.class_tutes ct on ct.id = pi.tute_id
    where pi.active
    group by pi.tute_id, ct.name
    order by pi.tute_id
  loop
    perform 1 from public.class_tutes where id = t.tute_id for update;
    select coalesce(sum(qty), 0) into have from public.tute_stock_moves where tute_id = t.tute_id;
    if have < t.n then
      raise exception 'Only % copies of % on hand. Count the shelf before handing over.', have, t.name
        using errcode = 'P0001';
    end if;
    -- One move per class, so each class's copies stay on its own report.
    insert into public.tute_stock_moves (tute_id, qty, kind, class_id, month, ref_id, note, created_by)
    select t.tute_id, -sum(pi.qty)::integer, 'post_out', pi.class_id, rd.month, p_round, 'Speed Post', (select auth.uid())
    from public.post_parcel_items pi
    join public.post_parcels pp on pp.id = pi.parcel_id and pp.round_id = p_round
    where pi.active and pi.tute_id = t.tute_id
    group by pi.class_id;
  end loop;

  update public.tute_stock_reservations set status = 'committed', resolved_at = now()
   where round_id = p_round and status = 'active';
  update public.post_parcels set status = 'handed_over', status_at = now()
   where round_id = p_round and status = 'packed';
  get diagnostics posted = row_count;
  update public.post_rounds
     set status = 'handed_over', receipt_total = p_receipt_total,
         handed_over_by = (select auth.uid()), handed_over_at = now()
   where id = p_round;
  perform public.write_activity('post.round_handed_over', 'post_round', p_round::text, null,
    'Handed over ' || posted || ' Speed Post parcels (' || public.month_name(rd.month) || ')',
    jsonb_build_object('parcels', posted, 'receipt_total', p_receipt_total));
  perform public.send_tute_stock_alerts();
  return posted;
end;
$$;

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke all on function public.post_label_job_rows(uuid) from public, anon, authenticated;

revoke all on function public.post_draft_labels(uuid) from public, anon;
revoke all on function public.post_round_labels(uuid) from public, anon;
revoke all on function public.post_label_job_create(uuid, text, integer, uuid[], text, jsonb, integer, boolean, boolean, integer, text, uuid) from public, anon;
revoke all on function public.post_label_job_get(uuid) from public, anon;
revoke all on function public.post_label_job_printed(uuid) from public, anon;
revoke all on function public.post_label_job_applied(uuid, uuid[]) from public, anon;
revoke all on function public.post_parcel_correct(uuid, integer, jsonb, boolean) from public, anon;
revoke all on function public.post_label_layouts_list() from public, anon;
revoke all on function public.post_label_layout_save(text, jsonb) from public, anon;
revoke all on function public.post_label_layout_delete(uuid) from public, anon;
revoke all on function public.post_label_fits_list(uuid) from public, anon;
revoke all on function public.post_label_fit_approve(uuid, text, text) from public, anon;

grant execute on function public.post_draft_labels(uuid) to authenticated;
grant execute on function public.post_round_labels(uuid) to authenticated;
grant execute on function public.post_label_job_create(uuid, text, integer, uuid[], text, jsonb, integer, boolean, boolean, integer, text, uuid) to authenticated;
grant execute on function public.post_label_job_get(uuid) to authenticated;
grant execute on function public.post_label_job_printed(uuid) to authenticated;
grant execute on function public.post_label_job_applied(uuid, uuid[]) to authenticated;
grant execute on function public.post_parcel_correct(uuid, integer, jsonb, boolean) to authenticated;
grant execute on function public.post_label_layouts_list() to authenticated;
grant execute on function public.post_label_layout_save(text, jsonb) to authenticated;
grant execute on function public.post_label_layout_delete(uuid) to authenticated;
grant execute on function public.post_label_fits_list(uuid) to authenticated;
grant execute on function public.post_label_fit_approve(uuid, text, text) to authenticated;
