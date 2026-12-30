-- =============================================================================
-- Speed Post: a cancelled round stays on the tabs and can be brought back. Safe to run more than once.
-- Run after 20270225000135.
--
--   cancelled_at            When the round was cancelled. The parcels it took along have the same time, so a
--                           parcel taken out before that stays out.
--   cancel_undo             What a cancel clears and nothing else remembers: tracking numbers, and the titles
--                           this round left out on purpose.
--   post_round_cancel       As before, and writes down the two above.
--   post_round_cancel_undo  Brings the round back as it was. Refused while another round has the same tutes for
--                           the same students. A list added after the cancel learns who is in this round.
--   post_month_rounds       Also gives cancelled rounds, to people who see the whole of Speed Post.
-- =============================================================================

alter table public.post_rounds add column if not exists cancelled_at timestamptz;
alter table public.post_rounds add column if not exists cancel_undo jsonb;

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
  select id, status, month, draft_id into rd from public.post_rounds where id = p_round for update;
  if rd.id is null then
    raise exception 'Round not found.' using errcode = 'P0001';
  end if;
  if rd.status <> 'packing' then
    raise exception 'Only a round still being packed can be cancelled.' using errcode = 'P0001';
  end if;
  update public.post_rounds set
    status = 'cancelled',
    cancelled_at = now(),
    cancel_undo = jsonb_build_object(
      'numbers', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'no', p.tracking_no)), '[]'::jsonb)
                    from public.post_parcels p where p.round_id = p_round and p.status in ('planned', 'packed') and p.tracking_no is not null),
      'left_out', (select coalesce(jsonb_agg(jsonb_build_object('key', o.student_key, 'tute', o.tute_id, 'month', o.month)), '[]'::jsonb)
                     from public.post_omissions o where o.draft_id = rd.draft_id))
   where id = p_round;
  update public.post_parcel_items set active = false
   where parcel_id in (select id from public.post_parcels where round_id = p_round);
  update public.post_parcels set status = 'void', status_at = now(), tracking_no = null
   where round_id = p_round and status in ('planned', 'packed');
  update public.tute_stock_reservations set status = 'released', resolved_at = now()
   where round_id = p_round and status = 'active';
  -- Titles left out by this release can be sent again.
  delete from public.post_omissions o where o.draft_id = rd.draft_id;
  perform public.write_activity('post.round_cancelled', 'post_round', p_round::text, null,
    'Cancelled a ' || public.month_name(rd.month) || ' Speed Post round', '{}'::jsonb);
end;
$$;

create or replace function public.post_round_cancel_undo(p_round uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  rd public.post_rounds;
  clash record;
  t record;
  d uuid;
  c uuid;
  ids uuid[];
  shortages text := '';
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to bring rounds back.' using errcode = '42501';
  end if;
  -- Lists and releases of this batch wait, so nobody gets into another round meanwhile.
  perform 1 from public.post_drafts
   where state = 'open' and batch_id = (select batch_id from public.post_rounds where id = p_round) order by id for update;
  select * into rd from public.post_rounds where id = p_round for update;
  if rd.id is null then
    raise exception 'Round not found.' using errcode = 'P0001';
  end if;
  if rd.status = 'packing' then
    -- Pressed twice, or the network retried: it is already back.
    return 0;
  end if;
  if rd.status <> 'cancelled' then
    raise exception 'This round is not cancelled. Refresh the page.' using errcode = 'P0001';
  end if;
  if rd.cancelled_at is null then
    raise exception 'This round was cancelled before there was an Undo, so it can''t come back.' using errcode = 'P0001';
  end if;

  select array_agg(id) into ids from public.post_parcels
   where round_id = p_round and status = 'void' and status_at = rd.cancelled_at;

  -- The same tutes for the same student in another round by now? A student without a Student ID can have another
  -- key there, so the lists are compared too.
  -- shortcut: a student whose name and phone are both written differently is missed, as in a new list.
  with mine as (
    select student_key, tute_id, month from public.post_parcel_items where parcel_id = any (ids)
  ), keys as (
    select student_key as mine, student_key as other from mine
    union
    select r.recipient_key, k.key from public.post_draft_rows r cross join lateral unnest(r.also) k(key) where r.draft_id = rd.draft_id
    union
    select k.key, o.recipient_key from public.post_draft_rows o cross join lateral unnest(o.also) k(key)
    union
    select r.recipient_key, was.recipient_key
    from public.post_draft_rows r
    cross join lateral public.post_prior_row(rd.batch_id, r.draft_id, r.card_id, regexp_replace(r.source_key, '^sp:', ''), r.source) was
    where r.draft_id = rd.draft_id and r.source_key not like 'one:%'
      and r.recipient_key <> all (was.kept_apart) and was.recipient_key <> all (r.kept_apart)
  )
  select ro.status, count(distinct m.student_key) as n,
         case when ro.month = rd.month then 'round ' else public.month_name(ro.month) || ' round ' end || ro.round_no as name
    into clash
  from mine m
  join keys k on k.mine = m.student_key
  join public.post_parcel_items i on i.active and i.student_key = k.other and i.tute_id = m.tute_id and i.month = m.month
  join public.post_parcels p on p.id = i.parcel_id
  join public.post_rounds ro on ro.id = p.round_id
  group by ro.id
  order by ro.status = 'packing', ro.created_at desc
  limit 1;
  if clash.n > 0 then
    raise exception '% student% of this round % the same tutes in %. %', clash.n, case when clash.n = 1 then '' else 's' end,
      case when clash.n = 1 then 'has' else 'have' end, clash.name,
      case when clash.status = 'packing' then 'Cancel ' || clash.name || ' first, so nobody gets them twice.'
           else 'It is posted already, so this round can''t come back.' end
      using errcode = 'P0001';
  end if;

  -- The held copies went back to the shelf, and may be promised to somebody else by now.
  for t in
    select r.tute_id, ct.name, r.qty
    from public.tute_stock_reservations r join public.class_tutes ct on ct.id = r.tute_id
    where r.round_id = p_round and r.status = 'released' and r.resolved_at = rd.cancelled_at
    order by r.tute_id
  loop
    perform 1 from public.class_tutes where id = t.tute_id for update;
    if public.tute_available(t.tute_id) < t.qty then
      shortages := shortages || case when shortages = '' then '' else '; ' end
        || t.name || ' needs ' || t.qty || ', ' || greatest(public.tute_available(t.tute_id), 0) || ' free';
    end if;
  end loop;
  if shortages <> '' then
    raise exception 'Not enough stock to bring it back: %. Print or count first.', shortages using errcode = 'P0001';
  end if;
  update public.tute_stock_reservations set status = 'active', resolved_at = null
   where round_id = p_round and status = 'released' and resolved_at = rd.cancelled_at;

  begin
    update public.post_parcels p set
      status = case when p.packed_at is null then 'planned' else 'packed' end, status_at = null, tracking_no = x.no
    from public.post_parcels o
    left join jsonb_to_recordset(rd.cancel_undo -> 'numbers') as x(id uuid, no text) on x.id = o.id
    where o.id = any (ids) and p.id = o.id;
  exception when unique_violation then
    raise exception 'A tracking number of this round is on another parcel now. Take it off there first.' using errcode = 'P0001';
  end;
  update public.post_parcel_items set active = true where parcel_id = any (ids);
  insert into public.post_omissions (student_key, tute_id, month, draft_id)
  select x.key, x.tute, x.month, rd.draft_id
  from jsonb_to_recordset(rd.cancel_undo -> 'left_out') as x(key text, tute uuid, month date)
  join public.class_tutes ct on ct.id = x.tute
  on conflict do nothing;
  update public.post_rounds set status = 'packing', cancelled_at = null, cancel_undo = null where id = p_round;

  -- A list added after the cancel took these students for new ones. It knows them again, as if it came later.
  for d in select id from public.post_drafts where batch_id = rd.batch_id and state = 'open' loop
    update public.post_draft_rows r set also = array_append(r.also, m.key), updated_at = now()
    from (
      select x.id, was.recipient_key as key
      from public.post_draft_rows x
      cross join lateral public.post_prior_row(rd.batch_id, d, x.card_id, regexp_replace(x.source_key, '^sp:', ''), x.source) was
      where x.draft_id = d and x.source_key not like 'one:%'
        and was.recipient_key <> x.recipient_key and was.recipient_key <> all (x.also) and was.recipient_key <> all (x.kept_apart)
    ) m
    where r.id = m.id;
    -- This one is the month's first round again.
    update public.post_drafts set kind = 'top_up' where id = d and month = rd.month;
    perform public.post_draft_touch(d);
  end loop;
  for c in select distinct card_id from public.post_draft_rows
            where draft_id = rd.draft_id and source_key not like 'one:%' and source_key not like 'sp:%' loop
    insert into public.post_month_lists (card_id, class_id, month, file_name, uploaded_by, uploaded_at)
    select pc.id, pc.class_id, rd.month,
           coalesce((select u.file_name from public.post_uploads u where u.draft_id = rd.draft_id and u.card_id = c and u.applied_revision is not null
                      order by u.created_at desc limit 1), ''), (select auth.uid()), now()
    from public.post_cards pc where pc.id = c
    on conflict (card_id, month) do nothing;
    perform public.post_draft_list_sync(rd.draft_id, c);
  end loop;

  perform public.write_activity('post.round_restored', 'post_round', p_round::text, null,
    'Brought back a cancelled ' || public.month_name(rd.month) || ' Speed Post round', jsonb_build_object('parcels', coalesce(cardinality(ids), 0)));
  return coalesce(cardinality(ids), 0);
end;
$$;

create or replace function public.post_month_rounds(p_batch uuid, p_month date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'next', coalesce(max(r.round_no), 0) + 1,
    'preparing', public.has_page('post') and exists (
      select 1 from public.post_drafts d where d.batch_id = p_batch and d.month = p_month and d.state = 'open'),
    'rounds', coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'round_no', r.round_no, 'status', r.status, 'handed_over_at', r.handed_over_at,
      'parcels', p.parcels, 'to_pack', p.to_pack, 'to_label', p.to_label) order by r.round_no)
      filter (where r.status <> 'cancelled' or (r.cancelled_at is not null and public.has_page('post'))), '[]'::jsonb))
  from public.post_rounds r
  cross join lateral (
    select count(*) as parcels, count(*) filter (where pp.status = 'planned') as to_pack,
           count(*) filter (where pp.applied_rev is distinct from pp.label_rev) as to_label
    from public.post_parcels pp where pp.round_id = r.id and pp.status <> 'void'
  ) p
  where r.batch_id = p_batch and r.month = p_month
    and (public.has_page('post') or public.post_duty(r.id, 'pack') or public.post_duty(r.id, 'label'));
$$;

revoke all on function public.post_round_cancel(uuid) from public, anon;
revoke all on function public.post_round_cancel_undo(uuid) from public, anon;
revoke all on function public.post_month_rounds(uuid, date) from public, anon;
grant execute on function public.post_round_cancel(uuid) to authenticated;
grant execute on function public.post_round_cancel_undo(uuid) to authenticated;
grant execute on function public.post_month_rounds(uuid, date) to authenticated;
