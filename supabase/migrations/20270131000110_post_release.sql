-- =============================================================================
-- Speed Post release: one reviewed draft becomes one round (docs/SPEED_POST_SYSTEM_PLAN.md).
-- Safe to run more than once. Only batches with post_pilot switched on can release.
--
--   post_draft_plan     The resolver's rows with each parcel's tray and slot, shared by the
--                       preview and the release so both see the same parcels in the same order.
--   post_draft_release  Checks the draft once more, reserves copies by quantity and freezes the
--                       parcels (names, address, phones, reference, tray and slot) and their items.
--   Stock paths         Void, hand over and returns now count copies (sum of qty), not item rows.
--   post_round_build    Refuses pilot batches, so nothing skips review.
-- =============================================================================

alter table public.post_rounds add column if not exists draft_id uuid references public.post_drafts (id) on delete set null;
alter table public.post_rounds add column if not exists request_id uuid;
alter table public.post_rounds add column if not exists grouping text;
create unique index if not exists post_rounds_draft_unique on public.post_rounds (draft_id) where draft_id is not null;
create unique index if not exists post_rounds_request_unique on public.post_rounds (request_id) where request_id is not null;

-- Label snapshot and packing place, copied once at release. Later list edits never change them.
alter table public.post_parcels add column if not exists city text not null default '';
alter table public.post_parcels add column if not exists phone1 text;
alter table public.post_parcels add column if not exists phone2 text;
alter table public.post_parcels add column if not exists reference text not null default '';
alter table public.post_parcels add column if not exists tray integer;
alter table public.post_parcels add column if not exists slot integer;
alter table public.post_parcels add column if not exists group_key text;
alter table public.post_parcels add column if not exists handling text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'post_parcels_handling_check') then
    alter table public.post_parcels add constraint post_parcels_handling_check
      check (handling is null or handling in ('bulk', 'special'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'post_parcels_place_check') then
    alter table public.post_parcels add constraint post_parcels_place_check
      check ((tray is null) = (slot is null) and (tray is null or (tray between 1 and 100000 and slot between 1 and 100000)));
  end if;
end $$;
create unique index if not exists post_parcels_place_unique on public.post_parcels (round_id, tray, slot) where tray is not null;

-- -----------------------------------------------------------------------------
-- The plan: resolver rows plus tray (packing order) and slot for each item's parcel.
-- Trays: identical bulk parcels first (by card, then fewer titles), then one tray per special parcel.
-- -----------------------------------------------------------------------------
create or replace function public.post_draft_plan(p_draft uuid)
returns table (
  kind text, row_id uuid, recipient_key text, parcel_key text, card_id uuid,
  tute_id uuid, month date, qty integer, extra_qty integer, issue text,
  tray integer, slot integer, group_key text, special boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with d as (
    select * from public.post_drafts where id = p_draft
  ), res as materialized (
    select * from public.post_draft_resolve(p_draft)
  ), items as (
    select * from res where res.kind = 'item'
  ), card_rank as (
    select c.id, row_number() over (order by c.created_at, c.id) as rank, c.class_id
    from public.post_cards c where c.batch_id = (select batch_id from d)
  ), parcel_rows as (
    -- Every live row behind a parcel (a learner's rows on several cards, a household's learners).
    select distinct i.parcel_key, r.id, r.card_id, r.sets, r.source_row, r.recipient_key,
           exists (select 1 from public.post_draft_choices x where x.row_id = r.id) as individual
    from items i
    join public.post_draft_rows r on r.draft_id = p_draft and r.recipient_key = i.recipient_key and r.hold_reason is null
  ), parcels as (
    select t.parcel_key,
           string_agg(t.tute_id::text || 'x' || t.qty, ',' order by t.tute_id) as sig,
           count(*) as titles
    from (select i.parcel_key, i.tute_id, sum(i.qty) as qty from items i group by 1, 2) t
    group by t.parcel_key
  ), parcel_info as (
    select p.*,
      (select count(distinct pr.recipient_key) > 1 or count(distinct pr.card_id) > 1 or bool_or(pr.sets > 1)
              or bool_or(pr.individual) or bool_or(cr.class_id is null)
         from parcel_rows pr join card_rank cr on cr.id = pr.card_id where pr.parcel_key = p.parcel_key)
      or exists (select 1 from items i where i.parcel_key = p.parcel_key and i.month <> (select month from d)) as special,
      (select string_agg(distinct pr.card_id::text, ',') from parcel_rows pr where pr.parcel_key = p.parcel_key) as cards,
      (select min(cr.rank) from parcel_rows pr join card_rank cr on cr.id = pr.card_id where pr.parcel_key = p.parcel_key) as rank,
      (select min(pr.source_row) from parcel_rows pr where pr.parcel_key = p.parcel_key) as first_row
    from parcels p
  ), keyed as (
    select pi.*,
           case when pi.special then 'special:' || pi.parcel_key
                when (select grouping from d) = 'card' then pi.sig || '|' || pi.cards
                else pi.sig end as gkey
    from parcel_info pi
  ), placed as (
    select k.parcel_key, k.gkey, k.special,
           dense_rank() over (order by k.special, k.g_rank, case when k.special then 0 else k.g_titles end,
                                       k.g_first, k.g_sig, k.gkey) as tray,
           row_number() over (partition by k.gkey order by k.first_row, k.parcel_key) as slot
    from (select keyed.*, min(keyed.rank) over w as g_rank, max(keyed.titles) over w as g_titles,
                 min(keyed.first_row) over w as g_first, min(keyed.sig) over w as g_sig
          from keyed window w as (partition by keyed.gkey)) k
  )
  select r.kind, r.row_id, r.recipient_key, r.parcel_key, r.card_id, r.tute_id, r.month, r.qty, r.extra_qty, r.issue,
         p.tray::integer, p.slot::integer, p.gkey, p.special
  from res r
  left join placed p on r.kind = 'item' and p.parcel_key = r.parcel_key;
$$;

-- -----------------------------------------------------------------------------
-- The preview now reads the plan, adds tray numbers and a fingerprint for release to compare.
-- -----------------------------------------------------------------------------
create or replace function public.post_draft_preview(p_draft uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  d public.post_drafts;
begin
  if not public.has_page('post') then
    raise exception 'You are not allowed to see Speed Post drafts.' using errcode = '42501';
  end if;
  select * into d from public.post_drafts where id = p_draft;
  if d.id is null then
    raise exception 'Draft not found.' using errcode = 'P0001';
  end if;

  return (
    with res as materialized (
      select * from public.post_draft_plan(p_draft)
    ), items as (
      select * from res where kind = 'item'
    ), parcels as (
      select parcel_key, tray, group_key, special, count(distinct tute_id) as titles, sum(qty) as books
      from items group by parcel_key, tray, group_key, special
    ), trays as (
      select tray, min(group_key) as key, bool_or(special) as special, count(*) as n, sum(books) as books, max(titles) as titles
      from parcels group by tray
    ), base_sets as (
      -- Base sets: each learner's distinct sets (a set shared by two cards counts once) times sets per parcel.
      select coalesce(sum(n), 0) as n from (
        select recipient_key, issue, max(qty) as n from res
        where kind = 'set' and recipient_key in (select recipient_key from items)
        group by 1, 2
      ) z
    )
    select jsonb_build_object(
      'revision', d.revision,
      'fingerprint', (select md5(coalesce(string_agg(concat_ws('|', tray, slot, parcel_key, recipient_key, tute_id, month, qty), ',' order by tray, slot, recipient_key, tute_id, month), '')) from items),
      'grouping', d.grouping,
      'state', d.state,
      'totals', jsonb_build_object(
        'rows', (select count(*) from public.post_draft_rows where draft_id = p_draft),
        'learners', (select count(distinct recipient_key) from items),
        'parcels', (select count(*) from parcels),
        'base_sets', (select n from base_sets),
        'extras', (select coalesce(sum(extra_qty), 0) from items),
        'books', (select coalesce(sum(qty), 0) from items),
        'held', (select count(*) from res where kind = 'hold'),
        'done', (select count(*) from res where kind = 'done')),
      'groups', coalesce((select jsonb_agg(jsonb_build_object(
          'tray', tray, 'key', key, 'kind', case when special then 'special' else 'bulk' end,
          'parcels', n, 'books', books, 'titles', titles) order by tray) from trays), '[]'::jsonb),
      'pick', coalesce((select jsonb_agg(jsonb_build_object('tute_id', t.tute_id, 'name', ct.name, 'code', ct.code, 'qty', t.qty)
                                  order by lower(ct.name))
                         from (select tute_id, sum(qty)::int as qty from items group by tute_id) t
                         join public.class_tutes ct on ct.id = t.tute_id), '[]'::jsonb),
      'holds', coalesce((select jsonb_agg(jsonb_build_object('row_id', row_id, 'reason', issue)) from res where kind = 'hold'), '[]'::jsonb),
      'blockers', coalesce((select jsonb_agg(jsonb_build_object('row_id', row_id, 'issue', issue) order by issue, row_id)
                             from res where kind = 'issue'), '[]'::jsonb)
    )
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Release to packing. All or nothing: a failure leaves no round, parcels, holds or omissions.
-- Retrying the same request opens the same round.
-- -----------------------------------------------------------------------------
create or replace function public.post_draft_release(p_draft uuid, p_revision integer, p_fingerprint text, p_request uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.post_drafts;
  prior record;
  rid uuid;
  t record;
  shortages text := '';
  n integer;
  parcels integer;
  books integer;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to release Speed Post.' using errcode = '42501';
  end if;
  if p_request is null then
    raise exception 'Missing request id.' using errcode = 'P0001';
  end if;
  select * into d from public.post_drafts where id = p_draft for update;
  if d.id is null then
    raise exception 'Draft not found.' using errcode = 'P0001';
  end if;
  select id, draft_id, created_by into prior from public.post_rounds where request_id = p_request;
  if prior.id is not null then
    if prior.draft_id = p_draft and prior.created_by = (select auth.uid()) then
      return prior.id;
    end if;
    raise exception 'This release request was already used.' using errcode = 'P0001';
  end if;
  if d.state = 'released' then
    raise exception 'This draft was already released. Open its round from Speed Post.' using errcode = 'P0001';
  end if;
  if d.state <> 'open' then
    raise exception 'This draft is closed.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.batches where id = d.batch_id and post_pilot) then
    raise exception 'Prepare post is not switched on for this batch yet.' using errcode = 'P0001';
  end if;
  -- One release or old-style build at a time per batch and month.
  perform pg_advisory_xact_lock(hashtext('post-round:' || d.batch_id || ':' || d.month));
  if d.revision <> p_revision then
    raise exception 'The draft changed since you checked it. Check the totals again.' using errcode = '40001';
  end if;

  drop table if exists pg_temp.post_release;
  create temporary table pg_temp.post_release on commit drop as
    select * from public.post_draft_plan(p_draft);

  select count(*) into n from pg_temp.post_release where kind = 'issue';
  if n > 0 then
    raise exception '% thing% still need review before release.', n, case when n = 1 then '' else 's' end
      using errcode = 'P0001';
  end if;
  if (select md5(coalesce(string_agg(concat_ws('|', tray, slot, parcel_key, recipient_key, tute_id, month, qty), ',' order by tray, slot, recipient_key, tute_id, month), '')) from pg_temp.post_release where kind = 'item')
     is distinct from p_fingerprint then
    raise exception 'Something changed since you checked (cards, class tutes or earlier parcels). Check the totals again.'
      using errcode = '40001';
  end if;
  select count(distinct parcel_key), coalesce(sum(qty), 0) into parcels, books from pg_temp.post_release where kind = 'item';
  if parcels = 0 then
    raise exception 'Nothing to post: everyone is on hold or already has their tutes.' using errcode = 'P0001';
  end if;

  -- Enough free copies? Lock the tutes in ID order so two releases can't take the same copies.
  for t in
    select r.tute_id, ct.name, sum(r.qty)::integer as needed
    from pg_temp.post_release r join public.class_tutes ct on ct.id = r.tute_id
    where r.kind = 'item'
    group by r.tute_id, ct.name
    order by r.tute_id
  loop
    perform 1 from public.class_tutes where id = t.tute_id for update;
    if public.tute_available(t.tute_id) < t.needed then
      shortages := shortages || case when shortages = '' then '' else '; ' end
        || t.name || ' needs ' || t.needed || ', ' || greatest(public.tute_available(t.tute_id), 0) || ' free';
    end if;
  end loop;
  if shortages <> '' then
    raise exception 'Not enough stock: %. Print or count first, or hold the learners affected.', shortages
      using errcode = 'P0001';
  end if;

  insert into public.post_rounds (batch_id, month, kind, created_by, draft_id, request_id, grouping)
  values (d.batch_id, d.month, d.kind, (select auth.uid()), p_draft, p_request, d.grouping)
  returning id into rid;

  with prow as (
    select distinct i.parcel_key, r.id, r.recipient_key, r.source_row,
           coalesce(nullif(r.display_name, ''), r.source ->> 'name') as name,
           nullif(r.source ->> 'description', '') as ref, r.address, r.city, r.phone1, r.phone2
    from pg_temp.post_release i
    join public.post_draft_rows r on r.draft_id = p_draft and r.hold_reason is null and r.recipient_key = i.recipient_key
    where i.kind = 'item'
  ), learner as (
    select distinct on (parcel_key, recipient_key) * from prow order by parcel_key, recipient_key, source_row, id
  ), lead_row as (
    select distinct on (parcel_key) * from prow order by parcel_key, source_row, id
  ), pk as (
    select parcel_key, min(tray) as tray, min(slot) as slot, min(group_key) as group_key, bool_or(special) as special,
           min(recipient_key) as student_key
    from pg_temp.post_release where kind = 'item' group by parcel_key
  )
  insert into public.post_parcels
    (round_id, number, student_key, full_name, whatsapp, address, district, city, phone1, phone2, reference,
     tray, slot, group_key, handling)
  select rid, row_number() over (order by pk.tray, pk.slot), pk.student_key,
         left((select string_agg(l.name, ' & ' order by l.source_row, l.id) from learner l where l.parcel_key = pk.parcel_key), 300),
         case when f.phone1 is not null then '94' || substr(f.phone1, 2) end,
         coalesce(f.address, ''), coalesce(f.city, ''), coalesce(f.city, ''), f.phone1, f.phone2,
         left(coalesce((select string_agg(distinct p.ref, ' / ') from prow p where p.parcel_key = pk.parcel_key), ''), 300),
         pk.tray, pk.slot, pk.group_key, case when pk.special then 'special' else 'bulk' end
  from pk join lead_row f on f.parcel_key = pk.parcel_key;

  insert into public.post_parcel_items (parcel_id, tute_id, class_id, student_key, month, qty)
  select pp.id, i.tute_id,
         coalesce(
           (select c.class_id from public.post_draft_rows r
              join public.post_cards c on c.id = r.card_id
              join public.class_month_tutes cmt on cmt.class_id = c.class_id and cmt.tute_id = i.tute_id and cmt.month = i.month
             where r.draft_id = p_draft and r.recipient_key = i.recipient_key limit 1),
           (select c.class_id from public.post_cards c where c.id = i.card_id),
           (select cmt.class_id from public.class_month_tutes cmt join public.fee_classes fc on fc.id = cmt.class_id
             where cmt.tute_id = i.tute_id and fc.batch_id = d.batch_id order by cmt.month desc limit 1)),
         i.recipient_key, i.month, i.qty
  from pg_temp.post_release i
  join public.post_parcels pp on pp.round_id = rid and pp.tray = i.tray and pp.slot = i.slot
  where i.kind = 'item';

  insert into public.tute_stock_reservations (tute_id, round_id, month, qty)
  select tute_id, rid, d.month, sum(qty) from pg_temp.post_release where kind = 'item' group by tute_id;

  -- This month's standard set left out for a released learner (Send only, removed titles) stays out of top-ups.
  insert into public.post_omissions (student_key, tute_id, month, draft_id)
  select distinct r.recipient_key, s.tute_id, d.month, p_draft
  from public.post_draft_rows r
  join public.post_cards c on c.id = r.card_id
  cross join lateral (
    select x.tute_id from public.post_draft_sets x
     where x.draft_id = p_draft and x.card_id = r.card_id and x.kind = 'base' and x.month = d.month
    union
    select cmt.tute_id from public.class_month_tutes cmt
     where cmt.class_id = c.class_id and cmt.month = d.month
       and not exists (select 1 from public.post_draft_sets x
                        where x.draft_id = p_draft and x.card_id = r.card_id and x.kind = 'base' and x.month = d.month)
  ) s
  where r.draft_id = p_draft and r.hold_reason is null
    and r.recipient_key in (select recipient_key from pg_temp.post_release where kind = 'item')
    and not exists (select 1 from public.post_parcel_items pi
                     where pi.active and pi.student_key = r.recipient_key and pi.tute_id = s.tute_id and pi.month = d.month)
  on conflict do nothing;

  update public.post_drafts set state = 'released', round_id = rid, updated_at = now() where id = p_draft;

  perform public.write_activity('post.round_released', 'post_round', rid::text, null,
    'Released the ' || public.month_name(d.month) || ' Speed Post: ' || parcels || ' parcels, ' || books || ' books',
    jsonb_build_object('batch_id', d.batch_id, 'month', d.month, 'parcels', parcels, 'books', books,
                       'held', (select count(*) from pg_temp.post_release where kind = 'hold')));
  return rid;
end;
$$;

-- -----------------------------------------------------------------------------
-- Stock paths count copies. Bodies as in 20261217000065 apart from the marked changes.
-- -----------------------------------------------------------------------------
create or replace function public.post_parcel_void(p_parcel uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  pr record;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to change parcels.' using errcode = '42501';
  end if;
  select pp.id, pp.round_id, pp.status, pp.full_name, r.status as round_status into pr
    from public.post_parcels pp join public.post_rounds r on r.id = pp.round_id
   where pp.id = p_parcel
     for update of pp;
  if pr.id is null then
    raise exception 'Parcel not found.' using errcode = 'P0001';
  end if;
  if pr.round_status <> 'packing' or pr.status not in ('planned', 'packed') then
    raise exception 'Only parcels in a round still being packed can be taken out.' using errcode = 'P0001';
  end if;
  update public.tute_stock_reservations r
     set qty = r.qty - x.n
    from (select tute_id, sum(qty)::integer as n from public.post_parcel_items
          where parcel_id = p_parcel and active group by tute_id) x
   where r.round_id = pr.round_id and r.tute_id = x.tute_id and r.status = 'active';
  update public.post_parcel_items set active = false where parcel_id = p_parcel;
  update public.post_parcels set status = 'void', status_at = now(), tracking_no = null where id = p_parcel;
  perform public.write_activity('post.parcel_void', 'post_parcel', p_parcel::text, null,
    'Took parcel for ' || pr.full_name || ' out of the round', '{}'::jsonb);
end;
$$;

create or replace function public.post_round_cancel(p_round uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  rd record;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to cancel rounds.' using errcode = '42501';
  end if;
  select id, status, month into rd from public.post_rounds where id = p_round for update;
  if rd.id is null then
    raise exception 'Round not found.' using errcode = 'P0001';
  end if;
  if rd.status <> 'packing' then
    raise exception 'Only a round still being packed can be cancelled.' using errcode = 'P0001';
  end if;
  update public.post_parcel_items set active = false
   where parcel_id in (select id from public.post_parcels where round_id = p_round);
  update public.post_parcels set status = 'void', status_at = now(), tracking_no = null
   where round_id = p_round and status in ('planned', 'packed');
  update public.tute_stock_reservations set status = 'released', resolved_at = now()
   where round_id = p_round and status = 'active';
  update public.post_rounds set status = 'cancelled' where id = p_round;
  -- Titles left out by this release can be sent again.
  delete from public.post_omissions o
   where o.draft_id = (select draft_id from public.post_rounds where id = p_round);
  perform public.write_activity('post.round_cancelled', 'post_round', p_round::text, null,
    'Cancelled a ' || public.month_name(rd.month) || ' Speed Post round', '{}'::jsonb);
end;
$$;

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
  select id, status, month into rd from public.post_rounds where id = p_round for update;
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

create or replace function public.post_parcel_set_status(p_parcel uuid, p_status text, p_copies_ok boolean default true)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  pr record;
  t record;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to change parcels.' using errcode = '42501';
  end if;
  if p_status not in ('delivered', 'returned', 'lost') then
    raise exception 'Unknown parcel status.' using errcode = 'P0001';
  end if;
  select id, status, full_name, student_key into pr from public.post_parcels where id = p_parcel for update;
  if pr.id is null then
    raise exception 'Parcel not found.' using errcode = 'P0001';
  end if;
  if pr.status not in ('handed_over', 'delivered') then
    raise exception 'Only posted parcels can be marked delivered, returned or lost.' using errcode = 'P0001';
  end if;
  if p_status in ('returned', 'lost') then
    if p_status = 'returned' and coalesce(p_copies_ok, true) then
      for t in
        select tute_id, class_id, month, sum(qty)::integer as n from public.post_parcel_items
        where parcel_id = p_parcel and active group by tute_id, class_id, month
      loop
        perform 1 from public.class_tutes where id = t.tute_id for update;
        insert into public.tute_stock_moves (tute_id, qty, kind, class_id, month, ref_id, note, created_by)
        values (t.tute_id, t.n, 'return_in', t.class_id, t.month, p_parcel, 'Returned parcel', (select auth.uid()));
      end loop;
    end if;
    update public.post_parcel_items set active = false where parcel_id = p_parcel;
    -- Check the address before sending again.
    update public.student_addresses set checked = false
     where student_key in (select distinct student_key from public.post_parcel_items where parcel_id = p_parcel);
  end if;
  update public.post_parcels set status = p_status, status_at = now() where id = p_parcel;
  perform public.write_activity('post.parcel_' || p_status, 'post_parcel', p_parcel::text, null,
    'Parcel for ' || pr.full_name || ' ' || case p_status when 'delivered' then 'delivered'
      when 'returned' then 'came back' else 'lost' end, '{}'::jsonb);
end;
$$;

-- -----------------------------------------------------------------------------
-- The old builder (20261228000076) refuses pilot batches; omissions follow the 18-month cleanup.
-- -----------------------------------------------------------------------------
create or replace function public.post_round_build(p_batch uuid, p_month date, p_kind text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  m date := date_trunc('month', p_month)::date;
  rid uuid;
  pid uuid;
  t record;
  g record;
  shortages text := '';
  n integer := 0;
  parcels integer := 0;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to build post rounds.' using errcode = '42501';
  end if;
  if p_kind not in ('main', 'top_up') then
    raise exception 'Unknown round type.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.batches where id = p_batch) then
    raise exception 'Batch not found.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.batches where id = p_batch and post_pilot) then
    raise exception 'This batch uses Prepare post. Release the reviewed draft instead.' using errcode = 'P0001';
  end if;
  -- One build at a time per batch and month.
  perform pg_advisory_xact_lock(hashtext('post-round:' || p_batch || ':' || m));

  create temporary table if not exists pg_temp.post_build (
    student_key text, full_name text, whatsapp text, address text, district text,
    class_id uuid, tute_id uuid
  ) on commit drop;
  truncate pg_temp.post_build;

  insert into pg_temp.post_build
  select distinct on (s.student_key, cmt.tute_id)
    s.student_key, a.full_name, coalesce(a.whatsapp, s.whatsapp), a.address, a.district, s.class_id, cmt.tute_id
  from public.post_list_students s
  join public.fee_classes fc on fc.id = s.class_id and fc.batch_id = p_batch
  join public.class_month_tutes cmt on cmt.class_id = s.class_id and cmt.month = m
  join public.student_addresses a on a.student_key = s.student_key and a.checked
  where s.month = m
    and not exists (select 1 from public.post_parcel_items pi
                    where pi.active and pi.student_key = s.student_key and pi.tute_id = cmt.tute_id and pi.month = m)
  order by s.student_key, cmt.tute_id, s.class_id;

  select count(*) into n from pg_temp.post_build;
  if n = 0 then
    raise exception 'Nobody to post for %: everyone on the Speed Post list with a confirmed address already has their tutes.',
      public.month_name(m) using errcode = 'P0001';
  end if;

  -- Enough free copies? Lock the tutes first so two rounds can't take the same copies.
  for t in
    select b.tute_id, ct.name, count(*)::integer as needed
    from pg_temp.post_build b join public.class_tutes ct on ct.id = b.tute_id
    group by b.tute_id, ct.name
    order by b.tute_id
  loop
    perform 1 from public.class_tutes where id = t.tute_id for update;
    if public.tute_available(t.tute_id) < t.needed then
      shortages := shortages || case when shortages = '' then '' else '; ' end
        || t.name || ' needs ' || t.needed || ', ' || greatest(public.tute_available(t.tute_id), 0) || ' free';
    end if;
  end loop;
  if shortages <> '' then
    raise exception 'Not enough stock: %. Print or count first.', shortages using errcode = 'P0001';
  end if;

  insert into public.post_rounds (batch_id, month, kind, created_by)
  values (p_batch, m, p_kind, (select auth.uid()))
  returning id into rid;

  -- One parcel per address (same home → one parcel with everyone's tutes).
  for g in
    select public.post_address_key(b.address) as akey,
           min(b.student_key) as student_key,
           string_agg(distinct b.full_name, ' & ') as full_name,
           max(b.whatsapp) as whatsapp,
           min(b.address) as address,
           max(b.district) as district
    from pg_temp.post_build b
    group by public.post_address_key(b.address)
    order by min(b.full_name)
  loop
    parcels := parcels + 1;
    insert into public.post_parcels (round_id, number, student_key, full_name, whatsapp, address, district)
    values (rid, parcels, g.student_key, left(g.full_name, 300), g.whatsapp, g.address, g.district)
    returning id into pid;
    insert into public.post_parcel_items (parcel_id, tute_id, class_id, student_key, month)
    select pid, b.tute_id, b.class_id, b.student_key, m
    from pg_temp.post_build b
    where public.post_address_key(b.address) = g.akey;
  end loop;

  insert into public.tute_stock_reservations (tute_id, round_id, month, qty)
  select b.tute_id, rid, m, count(*) from pg_temp.post_build b group by b.tute_id;

  perform public.write_activity('post.round_built', 'post_round', rid::text, null,
    case p_kind when 'main' then 'Built the ' else 'Built a top-up ' end || public.month_name(m)
      || ' Speed Post round: ' || parcels || ' parcels, ' || n || ' tutes',
    jsonb_build_object('batch_id', p_batch, 'month', m, 'parcels', parcels, 'tutes', n));
  return rid;
end;
$$;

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
  delete from public.post_omissions where month < (now() - interval '18 months')::date;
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
-- Grants
-- -----------------------------------------------------------------------------
revoke all on function public.post_draft_plan(uuid) from public, anon, authenticated;
revoke all on function public.post_draft_release(uuid, integer, text, uuid) from public, anon;
grant execute on function public.post_draft_release(uuid, integer, text, uuid) to authenticated;
