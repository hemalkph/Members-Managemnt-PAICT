-- =============================================================================
-- 129 POST NUMBERS AFTER HAND-OVER
-- - A round released from Prepare post is handed over without tracking numbers: the post office gives
--   them on the receipt. Packed and current label are still required. Older rounds keep their rule.
-- - Hand-over can be taken back by the same person for ten minutes, until a number is added.
-- - Tracking numbers can be added after hand-over, by the same people as before. A number is 13
--   characters (BA123456789LK, used once ever) or a 6 digit reference (used once in a round).
-- - One press marks a line's labels printed and stuck on.
-- - The packing view also gives each line's class names, tute codes, label counts and the posting time,
--   still with no student details.
--
-- Safe to run more than once. Run AFTER migration 128.
-- =============================================================================

-- When a parcel's number last changed, so hand-over is not taken back after numbers were added.
alter table public.post_parcels add column if not exists tracking_at timestamptz;

-- A 6 digit reference can come back in another year; a 13 character number never does.
create unique index if not exists post_parcels_tracking_once on public.post_parcels (tracking_no)
  where tracking_no is not null and char_length(tracking_no) > 6;
create unique index if not exists post_parcels_reference_once on public.post_parcels (round_id, tracking_no)
  where char_length(tracking_no) = 6;
drop index if exists public.post_parcels_tracking_unique;

-- -----------------------------------------------------------------------------
-- Hand over, and taking it back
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
  select id, status, month, draft_id, uses_stock into rd from public.post_rounds where id = p_round for update;
  if rd.id is null then
    raise exception 'Round not found.' using errcode = 'P0001';
  end if;
  if rd.status = 'handed_over' then
    -- Pressed twice, or the receipt total was written after the stamp: nothing else moves.
    update public.post_rounds set receipt_total = p_receipt_total where id = p_round and p_receipt_total is not null;
    return 0;
  end if;
  if rd.status <> 'packing' then
    raise exception 'This round was cancelled.' using errcode = 'P0001';
  end if;
  select count(*) into missing from public.post_parcels
   where round_id = p_round and status <> 'void'
     and (status <> 'packed' or (rd.draft_id is null and tracking_no is null));
  if missing > 0 then
    raise exception '% parcel% still need packing%.', missing, case when missing = 1 then '' else 's' end,
      case when rd.draft_id is null then ' or a tracking number' else '' end using errcode = 'P0001';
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
    where pi.active and rd.uses_stock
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

create or replace function public.post_round_handover_undo(p_round uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  rd record;
  n integer;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to hand over rounds.' using errcode = '42501';
  end if;
  select id, status, month, handed_over_by, handed_over_at into rd from public.post_rounds where id = p_round for update;
  if rd.id is null then
    raise exception 'Round not found.' using errcode = 'P0001';
  end if;
  if rd.status = 'packing' then
    -- Pressed twice, or the network retried: it is already back.
    return 0;
  end if;
  if rd.status <> 'handed_over' then
    raise exception 'This round was cancelled.' using errcode = 'P0001';
  end if;
  if rd.handed_over_by is distinct from (select auth.uid()) or rd.handed_over_at < now() - interval '10 minutes' then
    raise exception 'Only the person who stamped it can take it back, within 10 minutes.' using errcode = 'P0001';
  end if;
  perform 1 from public.post_parcels where round_id = p_round order by id for update;
  if exists (select 1 from public.post_parcels
              where round_id = p_round and (tracking_at > rd.handed_over_at or status in ('delivered', 'returned', 'lost'))) then
    raise exception 'Numbers were already added after the stamp, so it can''t be taken back.' using errcode = 'P0001';
  end if;

  -- The stock record is only ever added to: the same copies go back on the same class and month.
  insert into public.tute_stock_moves (tute_id, qty, kind, class_id, month, ref_id, note, created_by)
  select tute_id, -sum(qty)::integer, 'post_out', class_id, month, p_round, 'Speed Post taken back', (select auth.uid())
    from public.tute_stock_moves
   where ref_id = p_round and kind = 'post_out'
   group by tute_id, class_id, month
  having sum(qty) <> 0;
  update public.tute_stock_reservations set status = 'active', resolved_at = null
   where round_id = p_round and status = 'committed';
  update public.post_parcels set status = 'packed', status_at = null
   where round_id = p_round and status = 'handed_over';
  get diagnostics n = row_count;
  update public.post_rounds
     set status = 'packing', receipt_total = null, handed_over_by = null, handed_over_at = null
   where id = p_round;
  perform public.write_activity('post.round_taken_back', 'post_round', p_round::text, null,
    'Took back the hand-over of ' || n || ' Speed Post parcels (' || public.month_name(rd.month) || ')',
    jsonb_build_object('parcels', n));
  perform public.send_tute_stock_alerts();
  return n;
end;
$$;

-- -----------------------------------------------------------------------------
-- Tracking numbers
-- -----------------------------------------------------------------------------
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
  select pp.id, pp.round_id, r.draft_id into pr
    from public.post_parcels pp join public.post_rounds r on r.id = pp.round_id
   where pp.id = p_parcel;
  -- Older rounds: Speed Post edit only. Pilot rounds: also label staff assigned to the round.
  if not (public.has_page('post', true)
          or (pr.id is not null and pr.draft_id is not null and public.post_duty(pr.round_id, 'label'))) then
    raise exception 'You are not allowed to change parcels.' using errcode = '42501';
  end if;
  if code is not null and code !~ '^([A-Z]{2}[0-9]{9}[A-Z]{2}|[0-9]{6})$' then
    raise exception 'Use the 13 characters like BA123456789LK, or the 6 digit reference.' using errcode = 'P0001';
  end if;
  select pp.id, pp.status, pp.label_rev, pp.applied_rev, pp.tracking_no, r.status as round_status, r.draft_id into pr
    from public.post_parcels pp join public.post_rounds r on r.id = pp.round_id
   where pp.id = p_parcel
     for update of pp;
  if pr.id is null then
    raise exception 'Parcel not found.' using errcode = 'P0001';
  end if;
  -- The parcel's own status says whether it was posted: it is the row this call waits for and locks.
  if pr.status in ('handed_over', 'delivered') then
    if pr.draft_id is null then
      raise exception 'This round is already handed over.' using errcode = 'P0001';
    end if;
  elsif pr.round_status <> 'packing' then
    raise exception 'This parcel can''t get a number any more.' using errcode = 'P0001';
  elsif pr.draft_id is not null and code is not null and (pr.status <> 'packed' or pr.applied_rev is distinct from pr.label_rev) then
    raise exception 'Put this parcel''s current label on before adding its tracking number.' using errcode = 'P0001';
  end if;
  if pr.tracking_no is not distinct from code then
    return;
  end if;
  -- A corrected number has not been sent to the student yet.
  update public.post_parcels set tracking_no = code, tracking_at = clock_timestamp(), wa_sent_at = null where id = p_parcel;
exception when unique_violation then
  raise exception 'Tracking number % is already on another parcel.', code using errcode = 'P0001';
end;
$$;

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
    join public.post_rounds r on r.id = a.round_id
     and (r.status = 'packing'
          -- Numbers come after the stamp, so label staff keep the round until every parcel has one.
          or (r.status = 'handed_over' and a.duty = 'label'
              and exists (select 1 from public.post_parcels p
                           where p.round_id = r.id and p.status in ('handed_over', 'delivered') and p.tracking_no is null)))
    join public.batches b on b.id = r.batch_id
    join public.profiles p on p.id = a.staff_id and p.is_active and p.page_access ->> ('post_' || a.duty) = 'edit'
    where a.staff_id = (select auth.uid()) and coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2'
    group by r.id, r.month, r.kind, r.status, b.name
  ) y;
$$;

-- -----------------------------------------------------------------------------
-- Labels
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

  with sent as (
    select distinct u.id, u.rev
    from public.post_label_jobs j cross join lateral unnest(j.parcel_ids, j.revisions) as u(id, rev)
    where j.round_id = p_round
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'number', p.number, 'tray', p.tray, 'slot', p.slot,
           'special', p.handling = 'special',
           'name', p.full_name, 'address', p.address, 'city', p.city,
           'phone1', p.phone1, 'phone2', p.phone2, 'ref', p.reference,
           'status', p.status, 'tracking_no', p.tracking_no, 'label_rev', p.label_rev, 'printed_rev', p.printed_rev, 'applied_rev', p.applied_rev,
           -- Sent to the printer as the label reads now. An address changed since then has to be printed again.
           'sent', s.id is not null
         ) order by p.tray nulls last, p.slot, p.number), '[]'::jsonb)
    into out
  from public.post_parcels p
  left join sent s on s.id = p.id and s.rev = p.label_rev
  where p.round_id = p_round and p.status <> 'void';

  return jsonb_build_object(
    'round', jsonb_build_object('id', rd.id, 'batch_id', rd.batch_id, 'month', to_char(rd.month, 'YYYY-MM'),
                                'kind', rd.kind, 'status', rd.status, 'pilot', rd.draft_id is not null),
    'count', jsonb_array_length(out),
    -- How this round's labels were last printed, so the rest come out the same.
    'layout', (select j.layout from public.post_label_jobs j where j.round_id = p_round order by j.created_at desc, j.id desc limit 1),
    'parcels', out);
end;
$$;

-- One press for a line of the sheet: its labels came out and are stuck on. Off takes that back.
create or replace function public.post_labels_on(p_round uuid, p_trays integer[], p_on boolean default true)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  rd record;
  bad integer;
  n integer;
begin
  if not public.post_duty(p_round, 'label') then
    raise exception 'You are not allowed to apply Speed Post labels.' using errcode = '42501';
  end if;
  select id, status, draft_id into rd from public.post_rounds where id = p_round for share;
  if rd.id is null or rd.draft_id is null then
    raise exception 'Round not found.' using errcode = 'P0001';
  end if;
  if rd.status <> 'packing' then
    raise exception 'This round is no longer packing.' using errcode = 'P0001';
  end if;
  perform 1 from public.post_parcels where round_id = p_round and tray = any(p_trays) order by id for update;

  if not coalesce(p_on, true) then
    if exists (select 1 from public.post_parcels where round_id = p_round and tray = any(p_trays) and tracking_no is not null) then
      raise exception 'Some of these parcels already have a tracking number.' using errcode = 'P0001';
    end if;
    update public.post_parcels set applied_rev = null
     where round_id = p_round and tray = any(p_trays) and status = 'packed' and applied_rev is not null;
    get diagnostics n = row_count;
  else
    select count(*) into bad from public.post_parcels where round_id = p_round and tray = any(p_trays) and status = 'planned';
    if bad > 0 then
      raise exception '% parcel% still need packing.', bad, case when bad = 1 then '' else 's' end using errcode = 'P0001';
    end if;
    select count(*) into bad from public.post_parcels p
     where p.round_id = p_round and p.tray = any(p_trays) and p.status = 'packed' and p.applied_rev is distinct from p.label_rev
       and not exists (select 1 from public.post_label_jobs j cross join lateral unnest(j.parcel_ids, j.revisions) as u(id, rev)
                        where j.round_id = p_round and u.id = p.id and u.rev = p.label_rev);
    if bad > 0 then
      raise exception '% label% changed or not printed yet. Print % first.', bad, case when bad = 1 then ' is' else 's are' end,
        case when bad = 1 then 'it' else 'them' end using errcode = '40001';
    end if;
    update public.post_parcels set printed_rev = label_rev, applied_rev = label_rev
     where round_id = p_round and tray = any(p_trays) and status = 'packed' and applied_rev is distinct from label_rev;
    get diagnostics n = row_count;
  end if;
  if n > 0 then
    perform public.write_activity(case when coalesce(p_on, true) then 'post.labels_applied' else 'post.labels_taken_off' end,
      'post_round', p_round::text, null,
      case when coalesce(p_on, true) then 'Put on ' else 'Took back ' end || n || ' Speed Post label' || case when n = 1 then '' else 's' end,
      jsonb_build_object('trays', p_trays, 'labels', n));
  end if;
  return n;
end;
$$;

-- -----------------------------------------------------------------------------
-- The packing view: no names, addresses, phones, references or tracking numbers. Class names and counts only.
-- -----------------------------------------------------------------------------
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
  select r.id, r.month, r.kind, r.status, r.draft_id, r.handed_over_at, b.name as batch into rd
    from public.post_rounds r join public.batches b on b.id = r.batch_id where r.id = p_round;
  if rd.id is null then
    raise exception 'Round not found.' using errcode = 'P0001';
  end if;

  with counts as (
    select p.tray, bool_or(p.handling = 'special') as special, count(*) as total,
           count(*) filter (where p.status <> 'planned') as packed,
           count(*) filter (where p.status = 'planned') as remaining,
           count(*) filter (where p.applied_rev = p.label_rev) as labelled,
           count(p.tracking_no) as numbers,
           (array_agg(p.id order by p.slot))[1] as first_id
    from public.post_parcels p
    where p.round_id = p_round and p.status <> 'void' and p.tray is not null
    group by p.tray
  ), items as (
    select c.tray, jsonb_agg(jsonb_build_object('tute_id', i.tute_id, 'name', ct.name, 'code', ct.code, 'qty', i.qty,
                                                'rack_shelf', ct.rack_shelf, 'rack_slot', ct.rack_slot) order by ct.name) as items
    from counts c
    join public.post_parcel_items i on i.parcel_id = c.first_id and i.active
    join public.class_tutes ct on ct.id = i.tute_id
    group by c.tray
  ), named as (
    select x.tray, jsonb_agg(jsonb_build_object('name', x.name, 'parcels', x.n) order by x.n desc, x.name) as classes
    from (select p.tray, fc.name, count(distinct p.id) as n
            from public.post_parcels p
            join public.post_parcel_items i on i.parcel_id = p.id and i.active
            join public.fee_classes fc on fc.id = i.class_id
           where p.round_id = p_round and p.status <> 'void' and p.tray is not null
           group by p.tray, fc.name) x
    group by x.tray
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
           'items', coalesce(it.items, '[]'::jsonb), 'undo', u.n,
           'labelled', c.labelled, 'numbers', c.numbers, 'classes', coalesce(nm.classes, '[]'::jsonb)
         ) order by c.tray), '[]'::jsonb)
    into trays
  from counts c
  left join public.post_trays t on t.round_id = p_round and t.tray = c.tray
  left join public.profiles pr on pr.id = t.owner
  left join items it on it.tray = c.tray
  left join undo u on u.tray = c.tray
  left join named nm on nm.tray = c.tray;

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
                                'pilot', rd.draft_id is not null, 'batch', rd.batch, 'handed_over_at', rd.handed_over_at),
    'trays', trays,
    'pick', pick);
end;
$$;

-- -----------------------------------------------------------------------------
-- Grants (replaced functions keep theirs)
-- -----------------------------------------------------------------------------
revoke all on function public.post_round_handover_undo(uuid) from public, anon;
revoke all on function public.post_labels_on(uuid, integer[], boolean) from public, anon;
grant execute on function public.post_round_handover_undo(uuid) to authenticated;
grant execute on function public.post_labels_on(uuid, integer[], boolean) to authenticated;

notify pgrst, 'reload schema';
