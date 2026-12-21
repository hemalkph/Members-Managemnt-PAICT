-- =============================================================================
-- Speed Post at 5,000 rows (docs/superpowers/plans/2026-12-21-speed-post-final.md, Task 8). Safe to run more than once.
--
-- Same results, faster. The checks timed 7.5 s for a 5,000-row preview and 4 to 8 s for its release.
--   post_draft_resolve  Joins its own steps, whose size the planner can't know, so it compared every
--                       row with every other. Loop joins are switched off for it (4.6 s to 0.04 s).
--   post_draft_plan     The same, and a parcel's facts come from one grouped pass, not four lookups each.
--   post_draft_release  The working table gets statistics, and names and references are grouped once.
--   post_draft_labels   Names, references and learner counts grouped once, without loop joins.
--   Two indexes         Same-phone and same-address checks: the Prepare post overview took 63 s.
-- =============================================================================

alter function public.post_draft_resolve(uuid) set enable_nestloop = off;

-- Same-phone and same-address checks look each row's partners up instead of scanning the draft.
create index if not exists post_draft_rows_phone_idx on public.post_draft_rows (draft_id, phone1) where phone1 is not null;
create index if not exists post_draft_rows_address_idx on public.post_draft_rows (draft_id, public.post_address_key(address));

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
set enable_nestloop = off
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
  ), row_facts as (
    select pr.parcel_key, string_agg(distinct pr.card_id::text, ',') as cards, min(pr.source_row) as first_row
    from parcel_rows pr group by pr.parcel_key
  ), card_facts as (
    select pr.parcel_key,
           count(distinct pr.recipient_key) > 1 or count(distinct pr.card_id) > 1 or bool_or(pr.sets > 1)
             or bool_or(pr.individual) or bool_or(cr.class_id is null) as mixed,
           min(cr.rank) as rank
    from parcel_rows pr join card_rank cr on cr.id = pr.card_id group by pr.parcel_key
  ), other_month as (
    select distinct i.parcel_key from items i where i.month <> (select month from d)
  ), parcel_info as (
    select p.*, cf.mixed or om.parcel_key is not null as special, rf.cards, cf.rank, rf.first_row
    from parcels p
    left join row_facts rf on rf.parcel_key = p.parcel_key
    left join card_facts cf on cf.parcel_key = p.parcel_key
    left join other_month om on om.parcel_key = p.parcel_key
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
  analyze pg_temp.post_release;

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
  ), names as (
    select l.parcel_key, string_agg(l.name, ' & ' order by l.source_row, l.id) as full_name from learner l group by l.parcel_key
  ), refs as (
    select p.parcel_key, string_agg(distinct p.ref, ' / ') as reference from prow p group by p.parcel_key
  ), pk as (
    select parcel_key, min(tray) as tray, min(slot) as slot, min(group_key) as group_key, bool_or(special) as special,
           min(recipient_key) as student_key
    from pg_temp.post_release where kind = 'item' group by parcel_key
  )
  insert into public.post_parcels
    (round_id, number, student_key, full_name, whatsapp, address, district, city, phone1, phone2, reference,
     tray, slot, group_key, handling)
  select rid, row_number() over (order by pk.tray, pk.slot), pk.student_key,
         left(n.full_name, 300),
         case when f.phone1 is not null then '94' || substr(f.phone1, 2) end,
         coalesce(f.address, ''), coalesce(f.city, ''), coalesce(f.city, ''), f.phone1, f.phone2,
         left(coalesce(rf.reference, ''), 300),
         pk.tray, pk.slot, pk.group_key, case when pk.special then 'special' else 'bulk' end
  from pk join lead_row f on f.parcel_key = pk.parcel_key
  left join names n on n.parcel_key = pk.parcel_key
  left join refs rf on rf.parcel_key = pk.parcel_key;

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

create or replace function public.post_draft_labels(p_draft uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set enable_nestloop = off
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
  ), names as (
    select l.parcel_key, count(*) as learners, string_agg(l.name, ' & ' order by l.source_row, l.id) as full_name
    from learner l group by l.parcel_key
  ), refs as (
    select p.parcel_key, string_agg(distinct p.ref, ' / ') as reference from prow p group by p.parcel_key
  ), pk as (
    select parcel_key, min(tray) as tray, min(slot) as slot, bool_or(special) as special
    from plan group by parcel_key
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'key', pk.parcel_key,
           'row_id', f.id,
           'learners', coalesce(n.learners, 0),
           'tray', pk.tray,
           'slot', pk.slot,
           'special', pk.special,
           'name', left(n.full_name, 300),
           'address', coalesce(f.address, ''),
           'city', coalesce(f.city, ''),
           'phone1', f.phone1,
           'phone2', f.phone2,
           'ref', left(coalesce(rf.reference, ''), 300)
         ) order by pk.tray, pk.slot), '[]'::jsonb)
    into out
  from pk join lead_row f on f.parcel_key = pk.parcel_key
  left join names n on n.parcel_key = pk.parcel_key
  left join refs rf on rf.parcel_key = pk.parcel_key;

  return jsonb_build_object('batch_id', d.batch_id, 'state', d.state, 'labels', out);
end;
$$;

revoke all on function public.post_draft_plan(uuid) from public, anon, authenticated;
revoke all on function public.post_draft_labels(uuid) from public, anon;
grant execute on function public.post_draft_labels(uuid) to authenticated;
revoke all on function public.post_draft_release(uuid, integer, text, uuid) from public, anon;
grant execute on function public.post_draft_release(uuid, integer, text, uuid) to authenticated;
