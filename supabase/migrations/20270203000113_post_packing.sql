-- Speed Post packing station (Task 7).
-- Two duties a coordinator gives per round: packing (counts, books and racks, no contacts) and labels and
-- tracking (delivery details of that round only). Staff need the explicit page grant post_pack or post_label
-- (never by default, even for admins) and an assignment to the round. Coordinators (Speed Post edit) do both.
-- Bulk trays are counted, not ticked: each save carries a request ID and the tray's version, so a retry counts
-- once and a stale screen is refused. Undo takes back the last save while none of its labels is on.
-- Safe to run twice. has_page() is not changed.

-- -----------------------------------------------------------------------------
-- Tables (private: reached only through the functions below)
-- -----------------------------------------------------------------------------
create table if not exists public.post_round_assignments (
  round_id uuid not null references public.post_rounds(id) on delete cascade,
  staff_id uuid not null references public.profiles(id) on delete cascade,
  duty text not null check (duty in ('pack', 'label')),
  assigned_by uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz not null default now(),
  primary key (round_id, staff_id, duty)
);
create index if not exists post_round_assignments_staff_idx on public.post_round_assignments (staff_id, duty);

create table if not exists public.post_trays (
  round_id uuid not null references public.post_rounds(id) on delete cascade,
  tray integer not null check (tray > 0),
  version integer not null default 0 check (version >= 0),
  owner uuid references public.profiles(id) on delete set null,
  claimed_at timestamptz,
  primary key (round_id, tray)
);

create table if not exists public.post_pack_events (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.post_rounds(id) on delete cascade,
  tray integer not null,
  request_id uuid not null,
  actor uuid references public.profiles(id) on delete set null,
  qty integer not null check (qty between 1 and 5000),
  parcel_ids uuid[] not null check (cardinality(parcel_ids) = qty),
  created_at timestamptz not null default now(),
  undone_at timestamptz,
  undone_by uuid references public.profiles(id) on delete set null,
  undo_request uuid
);
create unique index if not exists post_pack_events_request_idx on public.post_pack_events (request_id);
create unique index if not exists post_pack_events_undo_idx on public.post_pack_events (undo_request) where undo_request is not null;
create index if not exists post_pack_events_tray_idx on public.post_pack_events (round_id, tray, created_at desc);

alter table public.post_round_assignments enable row level security;
alter table public.post_trays enable row level security;
alter table public.post_pack_events enable row level security;
revoke all on public.post_round_assignments, public.post_trays, public.post_pack_events from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Access
-- -----------------------------------------------------------------------------
-- A duty on one round: a coordinator, or someone with the explicit grant who is assigned to it and has
-- entered the two-step code. Read fresh on every call, so taking the grant or assignment away works at once.
create or replace function public.post_duty(p_round uuid, p_duty text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_page('post', true) or (
    p_duty in ('pack', 'label')
    and coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2'
    and exists (
      select 1
      from public.profiles p
      join public.post_round_assignments a on a.staff_id = p.id and a.round_id = p_round and a.duty = p_duty
      where p.id = (select auth.uid()) and p.is_active and p.page_access ->> ('post_' || p_duty) = 'edit'
    )
  );
$$;

-- What this person may do on a round, so the page picks a view before loading any data.
create or replace function public.post_round_access(p_round uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'view', public.has_page('post'), 'edit', public.has_page('post', true),
    'pack', public.post_duty(r.id, 'pack'), 'label', public.post_duty(r.id, 'label'),
    'pilot', r.draft_id is not null, 'status', r.status)
  from public.post_rounds r where r.id = p_round;
$$;

-- Rounds this person is assigned to and can still work on.
create or replace function public.post_my_rounds()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(x order by x ->> 'month' desc, x ->> 'id'), '[]'::jsonb)
  from (
    select jsonb_build_object('id', r.id, 'month', to_char(r.month, 'YYYY-MM'), 'kind', r.kind, 'status', r.status,
                              'batch', b.name, 'duties', array_agg(a.duty order by a.duty)) as x
    from public.post_round_assignments a
    join public.post_rounds r on r.id = a.round_id and r.status = 'packing'
    join public.batches b on b.id = r.batch_id
    join public.profiles p on p.id = a.staff_id and p.is_active and p.page_access ->> ('post_' || a.duty) = 'edit'
    where a.staff_id = (select auth.uid()) and coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2'
    group by r.id, r.month, r.kind, r.status, b.name
  ) y;
$$;

create or replace function public.post_round_staff(p_round uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_page('post', true) then
    raise exception 'Only a Speed Post coordinator can see who works on a round.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'assigned', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'duty', a.duty) order by p.full_name, a.duty)
      from public.post_round_assignments a join public.profiles p on p.id = a.staff_id
      where a.round_id = p_round), '[]'::jsonb),
    'eligible', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'duties',
               array_remove(array[case when p.page_access ->> 'post_pack' = 'edit' then 'pack' end,
                                  case when p.page_access ->> 'post_label' = 'edit' then 'label' end], null))
             order by p.full_name)
      from public.profiles p
      where p.is_active and (p.page_access ->> 'post_pack' = 'edit' or p.page_access ->> 'post_label' = 'edit')), '[]'::jsonb));
end;
$$;

create or replace function public.post_round_assign(p_round uuid, p_staff uuid, p_duty text, p_on boolean default true)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  rd record;
  nm text;
  job text := case p_duty when 'pack' then 'packing' else 'labels and tracking' end;
begin
  if not public.has_page('post', true) then
    raise exception 'Only a Speed Post coordinator can assign staff.' using errcode = '42501';
  end if;
  if p_duty is null or p_duty not in ('pack', 'label') then
    raise exception 'Choose packing or labels and tracking.' using errcode = '22023';
  end if;
  select id, status, draft_id, month into rd from public.post_rounds where id = p_round;
  if rd.id is null then
    raise exception 'Round not found.' using errcode = 'P0001';
  end if;
  if rd.draft_id is null then
    raise exception 'Staff are assigned to rounds released from Prepare post.' using errcode = 'P0001';
  end if;
  if coalesce(p_on, true) then
    if rd.status <> 'packing' then
      raise exception 'This round is no longer packing.' using errcode = 'P0001';
    end if;
    select full_name into nm from public.profiles
     where id = p_staff and is_active and page_access ->> ('post_' || p_duty) = 'edit';
    if not found then
      raise exception 'Give this person the Speed Post % job on their member page first.', job using errcode = 'P0001';
    end if;
    insert into public.post_round_assignments (round_id, staff_id, duty, assigned_by)
    values (p_round, p_staff, p_duty, (select auth.uid()))
    on conflict do nothing;
    if found then
      perform public.write_activity('post.staff_assigned', 'post_round', p_round::text, null,
        'Assigned ' || coalesce(nm, 'a member') || ' to ' || job || ' (' || public.month_name(rd.month) || ')',
        jsonb_build_object('staff', p_staff, 'duty', p_duty));
    end if;
  else
    delete from public.post_round_assignments where round_id = p_round and staff_id = p_staff and duty = p_duty;
    if found then
      select full_name into nm from public.profiles where id = p_staff;
      perform public.write_activity('post.staff_unassigned', 'post_round', p_round::text, null,
        'Took ' || coalesce(nm, 'a member') || ' off ' || job || ' (' || public.month_name(rd.month) || ')',
        jsonb_build_object('staff', p_staff, 'duty', p_duty));
    end if;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Packing
-- -----------------------------------------------------------------------------
-- Private: one tray's counts and version.
create or replace function public.post_tray_state(p_round uuid, p_tray integer)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('tray', p_tray,
    'total', count(*) filter (where p.status <> 'void'),
    'packed', count(*) filter (where p.status not in ('void', 'planned')),
    'remaining', count(*) filter (where p.status = 'planned'),
    'version', coalesce((select t.version from public.post_trays t where t.round_id = p_round and t.tray = p_tray), 0))
  from public.post_parcels p where p.round_id = p_round and p.tray = p_tray;
$$;

-- Private: check the round can still be packed, then lock the tray (created on first use) for this transaction.
-- The round is held "for share", so hand over and cancel wait for the save, and the save for them.
create or replace function public.post_tray_open(p_round uuid, p_tray integer)
returns public.post_trays
language plpgsql
security definer
set search_path = ''
as $$
declare
  rd record;
  t public.post_trays;
begin
  select id, status, draft_id into rd from public.post_rounds where id = p_round for share;
  if rd.id is null then
    raise exception 'Round not found.' using errcode = 'P0001';
  end if;
  if rd.draft_id is null then
    raise exception 'Trays are counted only in rounds released from Prepare post.' using errcode = 'P0001';
  end if;
  if rd.status <> 'packing' then
    raise exception 'This round is no longer packing.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.post_parcels where round_id = p_round and tray = p_tray and status <> 'void') then
    raise exception 'That tray is not in this round.' using errcode = 'P0001';
  end if;
  insert into public.post_trays (round_id, tray) values (p_round, p_tray) on conflict do nothing;
  select * into t from public.post_trays where round_id = p_round and tray = p_tray for update;
  return t;
end;
$$;

-- Trays with their counts, contents per parcel and rack places, plus the pick list. No names, addresses,
-- phones, references or tracking numbers: this is all a packer sees.
create or replace function public.post_packing_summary(p_round uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  rd record;
  trays jsonb;
  pick jsonb;
  me uuid := (select auth.uid());
begin
  if not (public.has_page('post') or public.post_duty(p_round, 'pack') or public.post_duty(p_round, 'label')) then
    raise exception 'You are not allowed to see this round.' using errcode = '42501';
  end if;
  select r.id, r.month, r.kind, r.status, r.draft_id, b.name as batch into rd
    from public.post_rounds r join public.batches b on b.id = r.batch_id where r.id = p_round;
  if rd.id is null then
    raise exception 'Round not found.' using errcode = 'P0001';
  end if;

  with counts as (
    select p.tray, bool_or(p.handling = 'special') as special, count(*) as total,
           count(*) filter (where p.status <> 'planned') as packed,
           count(*) filter (where p.status = 'planned') as remaining,
           (array_agg(p.id order by p.slot))[1] as first_id
    from public.post_parcels p
    where p.round_id = p_round and p.status <> 'void' and p.tray is not null
    group by p.tray
  ), items as (
    select c.tray, jsonb_agg(jsonb_build_object('tute_id', i.tute_id, 'name', ct.name, 'qty', i.qty,
                                                'rack_shelf', ct.rack_shelf, 'rack_slot', ct.rack_slot) order by ct.name) as items
    from counts c
    join public.post_parcel_items i on i.parcel_id = c.first_id and i.active
    join public.class_tutes ct on ct.id = i.tute_id
    group by c.tray
  ), last_ev as (
    select distinct on (e.tray) e.tray, e.parcel_ids
    from public.post_pack_events e
    where e.round_id = p_round and e.undone_at is null
    order by e.tray, e.created_at desc, e.id desc
  ), undo as (
    select le.tray,
           case when bool_or(x.applied_rev is not null or x.tracking_no is not null) then null
                else nullif(count(*) filter (where x.status = 'packed'), 0) end as n
    from last_ev le join public.post_parcels x on x.id = any(le.parcel_ids)
    group by le.tray
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'tray', c.tray, 'special', c.special, 'total', c.total, 'packed', c.packed, 'remaining', c.remaining,
           'version', coalesce(t.version, 0), 'owner', pr.full_name, 'mine', coalesce(t.owner = me, false),
           'items', coalesce(it.items, '[]'::jsonb), 'undo', u.n
         ) order by c.tray), '[]'::jsonb)
    into trays
  from counts c
  left join public.post_trays t on t.round_id = p_round and t.tray = c.tray
  left join public.profiles pr on pr.id = t.owner
  left join items it on it.tray = c.tray
  left join undo u on u.tray = c.tray;

  select coalesce(jsonb_agg(x order by x ->> 'name'), '[]'::jsonb) into pick
  from (
    select jsonb_build_object('tute_id', i.tute_id, 'name', ct.name, 'rack_shelf', ct.rack_shelf, 'rack_slot', ct.rack_slot,
                              'total', sum(i.qty), 'remaining', coalesce(sum(i.qty) filter (where p.status = 'planned'), 0)) as x
    from public.post_parcel_items i
    join public.post_parcels p on p.id = i.parcel_id and p.round_id = p_round and p.status <> 'void'
    join public.class_tutes ct on ct.id = i.tute_id
    where i.active
    group by i.tute_id, ct.name, ct.rack_shelf, ct.rack_slot
  ) y;

  return jsonb_build_object(
    'round', jsonb_build_object('id', rd.id, 'month', to_char(rd.month, 'YYYY-MM'), 'kind', rd.kind, 'status', rd.status,
                                'pilot', rd.draft_id is not null, 'batch', rd.batch),
    'trays', trays,
    'pick', pick);
end;
$$;

-- Claim a tray. A coordinator can take over a tray someone else claimed.
create or replace function public.post_tray_claim(p_round uuid, p_tray integer, p_takeover boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.post_trays;
  me uuid := (select auth.uid());
  nm text;
begin
  if not public.post_duty(p_round, 'pack') then
    raise exception 'You are not allowed to pack this round.' using errcode = '42501';
  end if;
  if coalesce(p_takeover, false) and not public.has_page('post', true) then
    raise exception 'Only a Speed Post coordinator can take over a tray.' using errcode = '42501';
  end if;
  t := public.post_tray_open(p_round, p_tray);
  if t.owner is not null and t.owner <> me and not coalesce(p_takeover, false) then
    select full_name into nm from public.profiles where id = t.owner;
    raise exception '% is packing this tray. A coordinator can take it over.', coalesce(nm, 'Someone else') using errcode = '40001';
  end if;
  if t.owner is distinct from me then
    update public.post_trays set owner = me, claimed_at = now(), version = version + 1
     where round_id = p_round and tray = p_tray;
    if t.owner is not null then
      perform public.write_activity('post.tray_taken_over', 'post_round', p_round::text, null,
        'Took over tray ' || p_tray, jsonb_build_object('tray', p_tray, 'from', t.owner));
    end if;
  end if;
  return public.post_tray_state(p_round, p_tray);
end;
$$;

-- Count the next N planned parcels of a tray as packed (in slot order). Returns counts and version only.
create or replace function public.post_tray_pack(p_round uuid, p_tray integer, p_qty integer, p_version integer, p_request uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.post_trays;
  ev record;
  ids uuid[];
  left_n integer;
  me uuid := (select auth.uid());
  nm text;
begin
  if not public.post_duty(p_round, 'pack') then
    raise exception 'You are not allowed to pack this round.' using errcode = '42501';
  end if;
  if p_request is null then
    raise exception 'Missing request ID.' using errcode = '22023';
  end if;
  select * into ev from public.post_pack_events where request_id = p_request;
  if ev.id is null then
    t := public.post_tray_open(p_round, p_tray);
    -- A copy of this request may have finished while we waited for the tray.
    select * into ev from public.post_pack_events where request_id = p_request;
  end if;
  if ev.id is not null then
    if ev.round_id <> p_round or ev.tray <> p_tray or ev.actor is distinct from me then
      raise exception 'That request was for another tray.' using errcode = '22023';
    end if;
    return public.post_tray_state(p_round, p_tray);
  end if;

  if t.owner is not null and t.owner <> me then
    select full_name into nm from public.profiles where id = t.owner;
    raise exception '% is packing this tray. A coordinator can take it over.', coalesce(nm, 'Someone else') using errcode = '40001';
  end if;
  if t.version <> coalesce(p_version, -1) then
    raise exception 'This tray changed since you opened it. Check the new count and save again.' using errcode = '40001';
  end if;
  if coalesce(p_qty, 0) < 1 then
    raise exception 'Pack at least one parcel.' using errcode = '22023';
  end if;
  select count(*) into left_n from public.post_parcels where round_id = p_round and tray = p_tray and status = 'planned';
  if p_qty > left_n then
    raise exception 'Only % left to pack in this tray.', left_n using errcode = '22023';
  end if;

  select array_agg(x.id order by x.slot) into ids
  from (select id, slot from public.post_parcels
        where round_id = p_round and tray = p_tray and status = 'planned'
        order by slot limit p_qty for update) x;
  if coalesce(cardinality(ids), 0) <> p_qty then
    raise exception 'This tray changed. Check the new count and save again.' using errcode = '40001';
  end if;
  update public.post_parcels set status = 'packed', packed_by = me, packed_at = now() where id = any(ids);
  insert into public.post_pack_events (round_id, tray, request_id, actor, qty, parcel_ids)
  values (p_round, p_tray, p_request, me, p_qty, ids);
  update public.post_trays set version = version + 1, owner = me, claimed_at = coalesce(claimed_at, now())
   where round_id = p_round and tray = p_tray;
  perform public.write_activity('post.tray_packed', 'post_round', p_round::text, null,
    'Packed ' || p_qty || ' parcel' || case when p_qty = 1 then '' else 's' end || ' in tray ' || p_tray,
    jsonb_build_object('tray', p_tray, 'qty', p_qty));
  return public.post_tray_state(p_round, p_tray);
end;
$$;

-- Take back the tray's last save, while none of its parcels has a label on or a tracking number.
create or replace function public.post_tray_undo(p_round uuid, p_tray integer, p_version integer, p_request uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.post_trays;
  ev record;
  n integer;
  me uuid := (select auth.uid());
  nm text;
begin
  if not public.post_duty(p_round, 'pack') then
    raise exception 'You are not allowed to pack this round.' using errcode = '42501';
  end if;
  if p_request is null then
    raise exception 'Missing request ID.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.post_pack_events where undo_request = p_request) then
    t := public.post_tray_open(p_round, p_tray);
  end if;
  select * into ev from public.post_pack_events where undo_request = p_request;
  if ev.id is not null then
    if ev.round_id <> p_round or ev.tray <> p_tray then
      raise exception 'That request was for another tray.' using errcode = '22023';
    end if;
    return public.post_tray_state(p_round, p_tray);
  end if;

  if t.owner is not null and t.owner <> me and not public.has_page('post', true) then
    select full_name into nm from public.profiles where id = t.owner;
    raise exception '% is packing this tray. A coordinator can take it over.', coalesce(nm, 'Someone else') using errcode = '40001';
  end if;
  if t.version <> coalesce(p_version, -1) then
    raise exception 'This tray changed since you opened it. Check the new count and try again.' using errcode = '40001';
  end if;
  select * into ev from public.post_pack_events
   where round_id = p_round and tray = p_tray and undone_at is null
   order by created_at desc, id desc limit 1;
  if ev.id is null then
    raise exception 'Nothing to undo in this tray.' using errcode = 'P0001';
  end if;
  perform 1 from public.post_parcels where id = any(ev.parcel_ids) order by id for update;
  if exists (select 1 from public.post_parcels where id = any(ev.parcel_ids) and (applied_rev is not null or tracking_no is not null)) then
    raise exception 'Labels are already on these parcels, so this count can''t be undone.' using errcode = 'P0001';
  end if;
  update public.post_parcels set status = 'planned', packed_by = null, packed_at = null
   where id = any(ev.parcel_ids) and status = 'packed';
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'Nothing to undo in this tray.' using errcode = 'P0001';
  end if;
  update public.post_pack_events set undone_at = now(), undone_by = me, undo_request = p_request where id = ev.id;
  update public.post_trays set version = version + 1 where round_id = p_round and tray = p_tray;
  perform public.write_activity('post.tray_unpacked', 'post_round', p_round::text, null,
    'Took back ' || n || ' packed parcel' || case when n = 1 then '' else 's' end || ' in tray ' || p_tray,
    jsonb_build_object('tray', p_tray, 'qty', n));
  return public.post_tray_state(p_round, p_tray);
end;
$$;

-- -----------------------------------------------------------------------------
-- Older per-parcel calls: unchanged for older rounds; pilot rounds pack by tray and track only labelled parcels.
-- -----------------------------------------------------------------------------
create or replace function public.post_parcel_pack(p_parcel uuid, p_packed boolean default true)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  pr record;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to pack parcels.' using errcode = '42501';
  end if;
  select pp.id, pp.status, r.status as round_status, r.draft_id into pr
    from public.post_parcels pp join public.post_rounds r on r.id = pp.round_id
   where pp.id = p_parcel
     for update of pp;
  if pr.id is null then
    raise exception 'Parcel not found.' using errcode = 'P0001';
  end if;
  if pr.draft_id is not null then
    raise exception 'Pack this round tray by tray on the packing station.' using errcode = 'P0001';
  end if;
  if pr.round_status <> 'packing' or pr.status not in ('planned', 'packed') then
    raise exception 'This parcel can''t be changed any more.' using errcode = 'P0001';
  end if;
  update public.post_parcels
     set status = case when coalesce(p_packed, true) then 'packed' else 'planned' end,
         packed_by = case when coalesce(p_packed, true) then (select auth.uid()) end,
         packed_at = case when coalesce(p_packed, true) then now() end
   where id = p_parcel;
end;
$$;

create or replace function public.post_parcel_set_tracking(p_parcel uuid, p_tracking text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  pr record;
  code text := nullif(upper(regexp_replace(coalesce(p_tracking, ''), '\s+', '', 'g')), '');
begin
  select pp.id, pp.round_id, pp.status, pp.label_rev, pp.applied_rev, r.status as round_status, r.draft_id into pr
    from public.post_parcels pp join public.post_rounds r on r.id = pp.round_id
   where pp.id = p_parcel;
  -- Older rounds: Speed Post edit only. Pilot rounds: also label staff assigned to the round.
  if not (public.has_page('post', true)
          or (pr.id is not null and pr.draft_id is not null and public.post_duty(pr.round_id, 'label'))) then
    raise exception 'You are not allowed to change parcels.' using errcode = '42501';
  end if;
  if code is not null and code !~ '^[A-Z0-9-]{6,40}$' then
    raise exception 'That doesn''t look like a tracking number (6–40 letters and digits).' using errcode = 'P0001';
  end if;
  select pp.id, pp.round_id, pp.status, pp.label_rev, pp.applied_rev, r.status as round_status, r.draft_id into pr
    from public.post_parcels pp join public.post_rounds r on r.id = pp.round_id
   where pp.id = p_parcel
     for update of pp;
  if pr.id is null then
    raise exception 'Parcel not found.' using errcode = 'P0001';
  end if;
  if pr.round_status <> 'packing' then
    raise exception 'This round is already handed over.' using errcode = 'P0001';
  end if;
  if pr.draft_id is not null and code is not null and (pr.status <> 'packed' or pr.applied_rev is distinct from pr.label_rev) then
    raise exception 'Put this parcel''s current label on before adding its tracking number.' using errcode = 'P0001';
  end if;
  if code is not null and exists (select 1 from public.post_parcels where tracking_no = code and id <> p_parcel) then
    raise exception 'Tracking number % is already on another parcel.', code using errcode = 'P0001';
  end if;
  update public.post_parcels set tracking_no = code where id = p_parcel;
end;
$$;

-- -----------------------------------------------------------------------------
-- Labels (as in migration 112): label staff assigned to the round may now read its delivery details,
-- prepare, print and apply its labels. Corrections, layouts and tight-fit approvals stay with coordinators.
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
  if not public.post_duty(p_round, 'label') then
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
           'status', p.status, 'tracking_no', p.tracking_no, 'label_rev', p.label_rev, 'printed_rev', p.printed_rev, 'applied_rev', p.applied_rev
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
  if not public.post_duty(p_round, 'label') then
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
  select * into j from public.post_label_jobs where id = p_job;
  -- A missing job gives a null round: only a coordinator passes, and then learns it is not found.
  if not public.post_duty(j.round_id, 'label') then
    raise exception 'You are not allowed to print Speed Post labels.' using errcode = '42501';
  end if;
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
  select * into j from public.post_label_jobs where id = p_job for update;
  -- A missing job gives a null round: only a coordinator passes, and then learns it is not found.
  if not public.post_duty(j.round_id, 'label') then
    raise exception 'You are not allowed to print Speed Post labels.' using errcode = '42501';
  end if;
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
  select * into j from public.post_label_jobs where id = p_job for update;
  -- A missing job gives a null round: only a coordinator passes, and then learns it is not found.
  if not public.post_duty(j.round_id, 'label') then
    raise exception 'You are not allowed to apply Speed Post labels.' using errcode = '42501';
  end if;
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

create or replace function public.post_label_layouts_list()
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
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'layout', layout) order by name)
                     from public.post_label_layouts), '[]'::jsonb);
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
  if not (public.has_page('post') or exists (
            select 1 from public.post_round_assignments a
            join public.post_rounds r on r.id = a.round_id and r.batch_id = p_batch and r.status = 'packing'
            where a.duty = 'label' and public.post_duty(a.round_id, 'label') and a.staff_id = (select auth.uid()))) then
    raise exception 'You are not allowed to see Speed Post labels.' using errcode = '42501';
  end if;
  return coalesce((select array_agg(fit_key order by fit_key) from public.post_label_fits where batch_id = p_batch), '{}');
end;
$$;

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke all on function public.post_duty(uuid, text) from public, anon, authenticated;
revoke all on function public.post_tray_state(uuid, integer) from public, anon, authenticated;
revoke all on function public.post_tray_open(uuid, integer) from public, anon, authenticated;

revoke all on function public.post_round_access(uuid) from public, anon;
revoke all on function public.post_my_rounds() from public, anon;
revoke all on function public.post_round_staff(uuid) from public, anon;
revoke all on function public.post_round_assign(uuid, uuid, text, boolean) from public, anon;
revoke all on function public.post_packing_summary(uuid) from public, anon;
revoke all on function public.post_tray_claim(uuid, integer, boolean) from public, anon;
revoke all on function public.post_tray_pack(uuid, integer, integer, integer, uuid) from public, anon;
revoke all on function public.post_tray_undo(uuid, integer, integer, uuid) from public, anon;
revoke all on function public.post_parcel_pack(uuid, boolean) from public, anon;
revoke all on function public.post_parcel_set_tracking(uuid, text) from public, anon;

grant execute on function public.post_round_access(uuid) to authenticated;
grant execute on function public.post_my_rounds() to authenticated;
grant execute on function public.post_round_staff(uuid) to authenticated;
grant execute on function public.post_round_assign(uuid, uuid, text, boolean) to authenticated;
grant execute on function public.post_packing_summary(uuid) to authenticated;
grant execute on function public.post_tray_claim(uuid, integer, boolean) to authenticated;
grant execute on function public.post_tray_pack(uuid, integer, integer, integer, uuid) to authenticated;
grant execute on function public.post_tray_undo(uuid, integer, integer, uuid) to authenticated;
grant execute on function public.post_parcel_pack(uuid, boolean) to authenticated;
grant execute on function public.post_parcel_set_tracking(uuid, text) to authenticated;
