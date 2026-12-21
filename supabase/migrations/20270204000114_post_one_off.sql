-- =============================================================================
-- Speed Post gaps (docs/superpowers/plans/2026-12-21-speed-post-final.md, Tasks 2 to 4). Safe to run more than once.
--
--   post_draft_one_off_add     A parcel for someone with no uploaded row (a teacher, a replacement kit).
--                              Its own internal ID (one:<uuid>), the books chosen as Send only, so it goes
--                              as its own special. Not on the card's list, so class totals and Tute stock
--                              lists do not count it.
--   post_draft_one_off_remove  Take a one-off back out before release.
--   post_draft_review / post_draft_apply  Replacing a card's file leaves its one-off rows alone.
--   post_draft_resolve         A title left out on purpose (post_omissions) is sent again when someone
--                              explicitly chooses it for that learner (Add, Send only or a final quantity).
-- =============================================================================

-- Replacing a card's file leaves its one-off rows alone.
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
      select * from public.post_draft_rows where draft_id = p_draft and card_id = u.card_id and source_key not like 'one:%'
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
   where r.draft_id = p_draft and r.card_id = card.id and r.source_key not like 'one:%'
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
  where r.draft_id = p_draft and r.card_id = card.id and r.source_key not like 'one:%'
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

-- -----------------------------------------------------------------------------
-- The resolver: an explicit choice sends a remembered omission again (all else as in 20270130000109).
-- -----------------------------------------------------------------------------
create or replace function public.post_draft_resolve(p_draft uuid)
returns table (
  kind text, row_id uuid, recipient_key text, parcel_key text, card_id uuid,
  tute_id uuid, month date, qty integer, extra_qty integer, issue text
)
language sql
stable
security definer
set search_path = ''
as $$
  with d as (
    select * from public.post_drafts where id = p_draft
  ), rws as (
    select r.id, r.recipient_key, r.card_id, r.sets, r.new_student, r.extras_decision, r.extras_rev,
           r.hold_reason, r.address_ok, r.issues, r.content_month, r.source_row,
           coalesce(r.content_month, d.month) as cm, c.class_id,
           coalesce('hh:' || r.household, 'r:' || r.recipient_key) as pkey,
           exists (select 1 from public.post_draft_choices x where x.row_id = r.id and x.action = 'only') as has_only,
           exists (select 1 from public.post_draft_choices x where x.row_id = r.id and x.action in ('only', 'add')) as individual
    from d
    join public.post_draft_rows r on r.draft_id = d.id
    join public.post_cards c on c.id = r.card_id
  ), live as (
    select * from rws where hold_reason is null
  ), learner as (
    -- A learner's parcel: the household's when one of their rows is in one.
    select l.recipient_key, min(l.pkey) as pkey, (array_agg(l.id order by l.source_row, l.id))[1] as first_row,
           (array_agg(l.card_id order by l.source_row, l.id))[1] as first_card
    from live l group by l.recipient_key
  ), base0 as (
    -- The set before the multiplier: Send only, else the card's own set for the month, else the class schedule.
    select l.id, x.tute_id, coalesce(x.month, l.cm) as month, x.qty, true as chosen
    from live l join public.post_draft_choices x on x.row_id = l.id and x.action = 'only'
    union all
    select l.id, s.tute_id, l.cm, s.qty, false
    from live l join public.post_draft_sets s on s.draft_id = p_draft and s.card_id = l.card_id and s.kind = 'base' and s.month = l.cm
    where not l.has_only
    union all
    select l.id, t.tute_id, l.cm, 1, false
    from live l join public.class_month_tutes t on t.class_id = l.class_id and t.month = l.cm
    where not l.has_only
      and not exists (select 1 from public.post_draft_sets s
                       where s.draft_id = p_draft and s.card_id = l.card_id and s.kind = 'base' and s.month = l.cm)
  ), base as (
    select b.id, b.tute_id, b.month,
           b.chosen or exists (select 1 from public.post_draft_choices f
                                where f.row_id = b.id and f.action = 'final' and f.tute_id = b.tute_id) as chosen,
           coalesce((select f.qty from public.post_draft_choices f
                      where f.row_id = b.id and f.action = 'final' and f.tute_id = b.tute_id), b.qty * l.sets) as qty
    from base0 b join live l on l.id = b.id
    where not exists (select 1 from public.post_draft_choices e where e.row_id = b.id and e.action = 'exclude' and e.tute_id = b.tute_id)
  ), extras as (
    select l.id, s.tute_id, l.cm as month, s.qty, false as chosen
    from live l join public.post_draft_sets s on s.draft_id = p_draft and s.card_id = l.card_id and s.kind = 'extra'
    where l.new_student and not l.individual and l.extras_decision = 'apply'
      and l.extras_rev = public.post_draft_extras_rev(p_draft, l.card_id)
    union all
    select l.id, x.tute_id, coalesce(x.month, l.cm), x.qty, true
    from live l join public.post_draft_choices x on x.row_id = l.id and x.action = 'add'
  ), per_learner as (
    -- A title shared by two of a learner's cards for the same month goes once; extras go on top.
    select coalesce(b.recipient_key, e.recipient_key) as recipient_key,
           coalesce(b.tute_id, e.tute_id) as tute_id,
           coalesce(b.month, e.month) as month,
           coalesce(b.qty, 0) + coalesce(e.qty, 0) as qty,
           coalesce(e.qty, 0) as extra_qty,
           coalesce(b.differs, false) as differs,
           coalesce(b.chosen, 0) + coalesce(e.chosen, 0) as chosen
    from (select l.recipient_key, b.tute_id, b.month, max(b.qty) as qty, count(distinct b.qty) > 1 as differs,
                 max(b.qty) filter (where b.chosen) as chosen
          from base b join live l on l.id = b.id group by 1, 2, 3) b
    full join (select l.recipient_key, e.tute_id, e.month, max(e.qty) as qty, max(e.qty) filter (where e.chosen) as chosen
               from extras e join live l on l.id = e.id group by 1, 2, 3) e
      on e.recipient_key = b.recipient_key and e.tute_id = b.tute_id and e.month = b.month
  ), due0 as (
    select p.*,
           (select sum(pi.qty)::int from public.post_parcel_items pi
             where pi.active and pi.student_key = p.recipient_key and pi.tute_id = p.tute_id and pi.month = p.month) as prior_qty,
           exists (select 1 from public.post_omissions o
                    where o.student_key = p.recipient_key and o.tute_id = p.tute_id and o.month = p.month) as remembered
    from per_learner p
  ), due as (
    -- A title left out on purpose stays out unless someone chose it again for this learner and month.
    select d.recipient_key, d.tute_id, d.month,
           case when d.remembered and d.chosen > 0 then d.chosen else d.qty end as qty,
           case when d.remembered and d.chosen > 0 then least(d.extra_qty, d.chosen) else d.extra_qty end as extra_qty,
           d.differs, d.prior_qty, d.remembered and d.chosen = 0 as omitted
    from due0 d
  ), issues as (
    select l.id, 'address'::text as issue from live l where not l.address_ok
    union all
    select l.id, 'month' from live l where l.content_month is null and 'ambiguous-month' = any (l.issues)
    union all
    select l.id, 'extras-pending' from live l
     where l.new_student and not l.individual
       and (l.extras_decision is null
            or (l.extras_decision = 'apply' and l.extras_rev is distinct from public.post_draft_extras_rev(p_draft, l.card_id)))
    union all
    select l.id, 'empty-set' from live l
     where not exists (select 1 from base b where b.id = l.id) and not exists (select 1 from extras e where e.id = l.id)
    union all
    select x.row_id, 'choice-stale' from public.post_draft_choices x join live l on l.id = x.row_id
     where x.action in ('exclude', 'final') and not exists (select 1 from base0 b where b.id = x.row_id and b.tute_id = x.tute_id)
    union all
    select distinct on (g.first_row, i.issue) g.first_row, i.issue
    from (select recipient_key, 'qty-range' as issue from due where qty not between 1 and 10
          union all select recipient_key, 'qty-differs' from due where differs
          union all select recipient_key, 'prior-qty' from due where prior_qty is not null and prior_qty < qty and not omitted) i
    join learner g on g.recipient_key = i.recipient_key
  )
  select 'item', g.first_row, x.recipient_key, g.pkey, g.first_card, x.tute_id, x.month, x.qty, x.extra_qty, null::text
  from due x join learner g on g.recipient_key = x.recipient_key
  where x.prior_qty is null and not x.omitted
  union all
  select 'hold', r.id, r.recipient_key, null, r.card_id, null, null, null, null, r.hold_reason from rws r where r.hold_reason is not null
  union all
  select 'issue', i.id, null, null, null, null, null, null, null, i.issue from issues i
  union all
  select 'set', l.id, l.recipient_key, null, l.card_id, null, null, l.sets, null, b.sig
  from live l
  join (select b0.id, string_agg(b0.tute_id::text || ':' || b0.month || ':' || b0.qty, ',' order by b0.tute_id, b0.month) as sig
        from base0 b0 group by b0.id) b on b.id = l.id
  union all
  select 'done', g.first_row, g.recipient_key, g.pkey, g.first_card, null, null, null, null, null
  from learner g
  where exists (select 1 from due x where x.recipient_key = g.recipient_key)
    and not exists (select 1 from due x where x.recipient_key = g.recipient_key and x.prior_qty is null and not x.omitted);
$$;

-- -----------------------------------------------------------------------------
-- One-off parcels
-- -----------------------------------------------------------------------------
create or replace function public.post_draft_one_off_add(p_draft uuid, p_card uuid, p_values jsonb, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.post_drafts;
  v jsonb := coalesce(p_values, '{}'::jsonb);
  k text := 'one:' || gen_random_uuid()::text;
  rid uuid;
  nm text := left(trim(coalesce(v ->> 'display_name', '')), 150);
  addr text := left(trim(coalesce(v ->> 'address', '')), 500);
  cty text := left(trim(coalesce(v ->> 'city', '')), 100);
  p1 text := nullif(trim(coalesce(v ->> 'phone1', '')), '');
  p2 text := nullif(trim(coalesce(v ->> 'phone2', '')), '');
  rev integer;
begin
  d := public.post_draft_lock(p_draft);
  if not exists (select 1 from public.post_cards where id = p_card and batch_id = d.batch_id and archived_at is null) then
    raise exception 'This card is not in the draft''s batch.' using errcode = 'P0001';
  end if;
  if nm = '' or addr = '' then
    raise exception 'A one-off parcel needs a name and an address.' using errcode = '22023';
  end if;
  if (p1 is not null and p1 !~ '^0[0-9]{9}$') or (p2 is not null and p2 !~ '^0[0-9]{9}$') then
    raise exception 'Phone numbers need 10 digits starting with 0.' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_items, '[]')) <> 'array' or jsonb_array_length(coalesce(p_items, '[]')) not between 1 and 50 then
    raise exception 'Choose 1 to 50 tutes for the parcel.' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) x
              where not exists (select 1 from public.class_tutes t where t.id::text = x ->> 'tute_id')
                 or coalesce(x ->> 'qty', '') !~ '^[0-9]{1,2}$'
                 or (x ->> 'qty')::int not between 1 and 10
                 or coalesce(x ->> 'month', '') !~ '^([0-9]{4}-[0-9]{2})?$') then
    raise exception 'Each tute needs 1 to 10 copies.' using errcode = 'P0001';
  end if;

  insert into public.post_draft_rows (draft_id, card_id, source_key, source_row, source, recipient_key,
    display_name, address, city, phone1, phone2, address_ok, confirmed_by, confirmed_at)
  values (p_draft, p_card, k,
    (select coalesce(max(source_row), 0) + 1 from public.post_draft_rows where draft_id = p_draft and card_id = p_card),
    jsonb_build_object('one_off', true, 'name', nm, 'address', addr, 'city', cty,
                       'mobile1', coalesce(p1, ''), 'mobile2', coalesce(p2, ''), 'description', ''),
    k, nm, addr, cty, p1, p2, true, (select auth.uid()), now())
  returning id into rid;

  insert into public.post_draft_choices (row_id, action, tute_id, month, qty, created_by)
  select distinct on (x ->> 'tute_id', coalesce(x ->> 'month', ''))
    rid, 'only', (x ->> 'tute_id')::uuid, (nullif(x ->> 'month', '') || '-01')::date, (x ->> 'qty')::int, (select auth.uid())
  from jsonb_array_elements(p_items) x;

  rev := public.post_draft_touch(p_draft);
  perform public.write_activity('post.one_off_added', 'post_draft', p_draft::text, null,
    'Added a one-off Speed Post parcel', jsonb_build_object('row_id', rid, 'card_id', p_card));
  return jsonb_build_object('id', rid, 'key', k, 'revision', rev);
end;
$$;

create or replace function public.post_draft_one_off_remove(p_row uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.post_draft_rows;
  rev integer;
begin
  select * into r from public.post_draft_rows where id = p_row;
  if r.id is null then
    if not public.has_page('post', true) then
      raise exception 'You are not allowed to prepare Speed Post.' using errcode = '42501';
    end if;
    raise exception 'Row not found.' using errcode = 'P0001';
  end if;
  perform public.post_draft_lock(r.draft_id);
  if r.source_key not like 'one:%' then
    raise exception 'Only one-off parcels can be removed here. Hold the row or replace the card''s file instead.' using errcode = 'P0001';
  end if;
  delete from public.post_draft_rows where id = p_row;
  rev := public.post_draft_touch(r.draft_id);
  perform public.write_activity('post.one_off_removed', 'post_draft', r.draft_id::text, null,
    'Removed a one-off Speed Post parcel', jsonb_build_object('row_id', p_row, 'card_id', r.card_id));
  return rev;
end;
$$;

revoke all on function public.post_draft_one_off_add(uuid, uuid, jsonb, jsonb) from public, anon;
revoke all on function public.post_draft_one_off_remove(uuid) from public, anon;
grant execute on function public.post_draft_one_off_add(uuid, uuid, jsonb, jsonb) to authenticated;
grant execute on function public.post_draft_one_off_remove(uuid) to authenticated;
