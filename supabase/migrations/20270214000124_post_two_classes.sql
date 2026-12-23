-- =============================================================================
-- The same student in two classes. Safe to run more than once.
--
-- Two real cases, and a person chooses: the student is on one list by mistake (remove that row),
-- or bought two cards (one learner, one parcel). Nothing is removed automatically.
--
--   removed_at              A row taken off its class. It is kept so it can be brought back and so the
--                           same file does not add it again. A removed row always has a hold reason, so
--                           the resolver, the plan, release and labels skip it as they skip held rows.
--   post_row_twins          The student's live rows on other cards: one learner, or the same first mobile
--                           unless someone said they are different students.
--   post_row_matches        The twins nobody has decided on yet, now also when both files have the same ID.
--   post_draft_rows_remove / post_draft_rows_restore  Take rows off their class, or bring them back.
--   post_draft_list_sync    The card's monthly list (Tute stock and class totals) from its live rows.
--   Overview, rows page, preview, review and apply leave removed rows out. One learner on two cards
--   now also counts under Specials, as the plan already packs it.
-- =============================================================================

alter table public.post_draft_rows add column if not exists removed_at timestamptz;
alter table public.post_draft_rows add column if not exists removed_by uuid references public.profiles (id) on delete set null;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'post_draft_rows_removed_is_held') then
    alter table public.post_draft_rows add constraint post_draft_rows_removed_is_held
      check (removed_at is null or hold_reason is not null);
  end if;
end $$;

create or replace function public.post_row_twins(p_row public.post_draft_rows)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(o.id order by o.source_row, o.id), '{}')
  from (
    select x.id, x.source_row from public.post_draft_rows x
     where x.draft_id = p_row.draft_id and x.recipient_key = p_row.recipient_key
       and x.card_id <> p_row.card_id and x.removed_at is null
    union
    select x.id, x.source_row from public.post_draft_rows x
     where x.draft_id = p_row.draft_id and p_row.phone1 is not null and x.phone1 = p_row.phone1
       and x.card_id <> p_row.card_id and x.removed_at is null and not (x.match_checked and p_row.match_checked)
  ) o
  where p_row.removed_at is null;
$$;

create or replace function public.post_row_matches(p_row public.post_draft_rows)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(o.id order by o.source_row, o.id), '{}')
  from public.post_draft_rows o
  where o.id = any (public.post_row_twins(p_row)) and not (o.match_checked and p_row.match_checked);
$$;

-- Other learners at the same address, not yet combined or kept apart. A pair that may be one student
-- is asked about first.
create or replace function public.post_row_homes(p_row public.post_draft_rows)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(o.id order by o.source_row, o.id), '{}')
  from public.post_draft_rows o
  where o.draft_id = p_row.draft_id and o.id <> p_row.id and o.recipient_key <> p_row.recipient_key
    and not p_row.home_checked and p_row.household is null and trim(p_row.address) <> ''
    and p_row.removed_at is null and o.removed_at is null
    and public.post_address_key(o.address) = public.post_address_key(p_row.address)
    and o.id <> all (public.post_row_matches(p_row));
$$;

create or replace function public.post_row_in(p_row public.post_draft_rows, p_filter text, p_month date, p_specials_card boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case coalesce(p_filter, 'all')
    when 'all' then true
    when 'issues' then not p_row.address_ok or (p_row.content_month is null and 'ambiguous-month' = any (p_row.issues))
    when 'matches' then cardinality(public.post_row_twins(p_row)) > 0
    when 'homes' then cardinality(public.post_row_homes(p_row)) > 0
    when 'new' then p_row.new_student
    when 'specials' then p_specials_card or p_row.sets > 1 or p_row.household is not null
                      or coalesce(p_row.content_month, p_month) <> p_month
                      or exists (select 1 from public.post_draft_choices x where x.row_id = p_row.id)
                      -- One learner on two cards goes as a special parcel, as the plan packs it.
                      or exists (select 1 from public.post_draft_rows o
                                  where o.draft_id = p_row.draft_id and o.recipient_key = p_row.recipient_key
                                    and o.card_id <> p_row.card_id and o.hold_reason is null)
    when 'holds' then p_row.hold_reason is not null
    when 'removed' then p_row.removed_at is not null
    else false
  end;
$$;

create or replace function public.post_draft_list_sync(p_draft uuid, p_card uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  m date := (select month from public.post_drafts where id = p_draft);
  n integer;
begin
  delete from public.post_list_students where card_id = p_card and month = m;
  -- A card with only one-off parcels has no list.
  insert into public.post_list_students (card_id, class_id, month, student_key, full_name, whatsapp)
  select distinct on (r.recipient_key) l.card_id, l.class_id, m, r.recipient_key, r.display_name,
    case when r.phone1 is not null then '94' || substr(r.phone1, 2) end
  from public.post_draft_rows r
  join public.post_month_lists l on l.card_id = r.card_id and l.month = m
  where r.draft_id = p_draft and r.card_id = p_card and r.source_key not like 'one:%' and r.removed_at is null
  order by r.recipient_key, r.source_row;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Take rows off their class. Each student must stay on at least one other card.
create or replace function public.post_draft_rows_remove(p_draft uuid, p_rows uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  homes text[];
  c uuid;
  n integer;
begin
  perform public.post_draft_lock(p_draft);
  if coalesce(cardinality(p_rows), 0) = 0
     or exists (select 1 from unnest(p_rows) i
                 where not exists (select 1 from public.post_draft_rows r
                                    where r.id = i and r.draft_id = p_draft and r.removed_at is null)) then
    raise exception 'These rows changed. Refresh and choose again.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.post_draft_rows r
              where r.id = any (p_rows)
                and not exists (select 1 from unnest(public.post_row_twins(r)) t where t <> all (p_rows))) then
    raise exception 'Only a student who stays in another class can be removed from this one.' using errcode = 'P0001';
  end if;
  select array_agg(distinct household) into homes from public.post_draft_rows where id = any (p_rows) and household is not null;

  update public.post_draft_rows set
    removed_at = now(), removed_by = (select auth.uid()),
    hold_reason = coalesce(hold_reason, 'Removed from this class'),
    household = null, match_checked = false, updated_at = now()
  where draft_id = p_draft and id = any (p_rows);
  get diagnostics n = row_count;

  -- A shared parcel with one learner left is an ordinary parcel again.
  update public.post_draft_rows r set household = null, updated_at = now()
   where r.draft_id = p_draft and r.household = any (homes)
     and (select count(distinct o.recipient_key) from public.post_draft_rows o
           where o.draft_id = p_draft and o.household = r.household) < 2;

  for c in select distinct card_id from public.post_draft_rows where id = any (p_rows) loop
    perform public.post_draft_list_sync(p_draft, c);
  end loop;
  perform public.post_draft_touch(p_draft);
  perform public.write_activity('post.class_row_removed', 'post_draft', p_draft::text, null,
    'Removed ' || n || ' Speed Post row' || case when n = 1 then '' else 's' end || ' from a second class',
    jsonb_build_object('row_ids', to_jsonb(p_rows)));
  return n;
end;
$$;

-- Bring removed rows back. The two-class question is asked again.
create or replace function public.post_draft_rows_restore(p_draft uuid, p_rows uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c uuid;
  n integer;
begin
  perform public.post_draft_lock(p_draft);
  update public.post_draft_rows set
    removed_at = null, removed_by = null,
    -- A hold someone set before the removal stays.
    hold_reason = nullif(hold_reason, 'Removed from this class'),
    updated_at = now()
  where draft_id = p_draft and id = any (p_rows) and removed_at is not null;
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'These rows are already back. Refresh the page.' using errcode = 'P0001';
  end if;
  for c in select distinct card_id from public.post_draft_rows where draft_id = p_draft and id = any (p_rows) loop
    perform public.post_draft_list_sync(p_draft, c);
  end loop;
  perform public.post_draft_touch(p_draft);
  perform public.write_activity('post.class_row_restored', 'post_draft', p_draft::text, null,
    'Brought ' || n || ' Speed Post row' || case when n = 1 then '' else 's' end || ' back to a class',
    jsonb_build_object('row_ids', to_jsonb(p_rows)));
  return n;
end;
$$;

-- -----------------------------------------------------------------------------
-- Reads and uploads, as before but without removed rows
-- -----------------------------------------------------------------------------
create or replace function public.post_draft_overview(p_batch uuid, p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  m date := date_trunc('month', p_month)::date;
  d public.post_drafts;
begin
  if not public.has_page('post') then
    raise exception 'You are not allowed to see Speed Post drafts.' using errcode = '42501';
  end if;
  -- The open draft, else the newest released one.
  select * into d from public.post_drafts
   where batch_id = p_batch and month = m and state in ('open', 'released')
   order by state = 'open' desc, created_at desc limit 1;

  return jsonb_build_object(
    'pilot', coalesce((select post_pilot from public.batches where id = p_batch), false),
    'has_main', exists (select 1 from public.post_rounds where batch_id = p_batch and month = m
                                                           and kind = 'main' and status <> 'cancelled'),
    'draft', case when d.id is null then null else jsonb_build_object(
      'id', d.id, 'month', to_char(d.month, 'YYYY-MM'), 'kind', d.kind, 'state', d.state,
      'revision', d.revision, 'grouping', d.grouping, 'round_id', d.round_id) end,
    'cards', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'class_id', c.class_id, 'class_name', fc.name, 'name', c.name, 'code', c.code,
        'ref_pattern', c.ref_pattern, 'is_default', c.is_default, 'archived', c.archived_at is not null,
        'rows', (select count(*) from public.post_draft_rows r where r.draft_id = d.id and r.card_id = c.id and r.removed_at is null),
        'new_students', (select count(*) from public.post_draft_rows r where r.draft_id = d.id and r.card_id = c.id and r.new_student
                           and r.removed_at is null),
        'new_pending', (select count(*) from public.post_draft_rows r where r.draft_id = d.id and r.card_id = c.id
                          and r.new_student and r.extras_decision is null and r.hold_reason is null),
        'held', (select count(*) from public.post_draft_rows r where r.draft_id = d.id and r.card_id = c.id and r.hold_reason is not null
                   and r.removed_at is null),
        'base_explicit', exists (select 1 from public.post_draft_sets s where s.draft_id = d.id and s.card_id = c.id
                                                                  and s.kind = 'base' and s.month = m),
        'base', coalesce((
          select jsonb_agg(jsonb_build_object('tute_id', x.tute_id, 'name', t.name, 'code', t.code, 'qty', x.qty) order by lower(t.name))
          from (select s.tute_id, s.qty from public.post_draft_sets s
                 where s.draft_id = d.id and s.card_id = c.id and s.kind = 'base' and s.month = m
                union all
                select cmt.tute_id, 1 from public.class_month_tutes cmt
                 where cmt.class_id = c.class_id and cmt.month = m
                   and not exists (select 1 from public.post_draft_sets s where s.draft_id = d.id and s.card_id = c.id
                                                                         and s.kind = 'base' and s.month = m)) x
          join public.class_tutes t on t.id = x.tute_id), '[]'::jsonb),
        'extras', coalesce((
          select jsonb_agg(jsonb_build_object('tute_id', s.tute_id, 'name', t.name, 'code', t.code, 'qty', s.qty) order by lower(t.name))
          from public.post_draft_sets s join public.class_tutes t on t.id = s.tute_id
          where s.draft_id = d.id and s.card_id = c.id and s.kind = 'extra'), '[]'::jsonb),
        'file_name', (select u.file_name from public.post_uploads u where u.draft_id = d.id and u.card_id = c.id
                       and u.applied_revision is not null order by u.created_at desc limit 1),
        'uploaded_at', (select u.created_at from public.post_uploads u where u.draft_id = d.id and u.card_id = c.id
                         and u.applied_revision is not null order by u.created_at desc limit 1))
        order by c.archived_at is not null, c.created_at, c.id)
      from public.post_cards c
      left join public.fee_classes fc on fc.id = c.class_id
      where c.batch_id = p_batch), '[]'::jsonb),
    'counts', case when d.id is null then null else (
      select jsonb_build_object(
        'rows', count(*),
        'clean', count(*) filter (where not r.address_ok and r.hold_reason is null and not public.post_row_needs_fix(r)),
        'overlaps', count(*) filter (where cardinality(public.post_row_matches(r)) > 0),
        'two_classes', count(*) filter (where cardinality(public.post_row_twins(r)) > 0),
        'homes', count(*) filter (where cardinality(public.post_row_homes(r)) > 0),
        'issues', count(*) filter (where public.post_row_in(r, 'issues', m, false)),
        'new', count(*) filter (where r.new_student),
        'specials', count(*) filter (where public.post_row_in(r, 'specials', m, c.class_id is null)),
        'holds', count(*) filter (where r.hold_reason is not null),
        'removed', (select count(*) from public.post_draft_rows x where x.draft_id = d.id and x.removed_at is not null))
      from public.post_draft_rows r join public.post_cards c on c.id = r.card_id
      where r.draft_id = d.id and r.removed_at is null) end,
    -- Free copies of every title this draft could post (card sets, extras, choices, class schedules).
    'stock', case when d.id is null then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('tute_id', t.id, 'name', t.name, 'code', t.code,
                                          'free', greatest(public.tute_available(t.id), 0)) order by lower(t.name))
      from public.class_tutes t
      where t.id in (
        select s.tute_id from public.post_draft_sets s where s.draft_id = d.id
        union
        select x.tute_id from public.post_draft_choices x join public.post_draft_rows r on r.id = x.row_id where r.draft_id = d.id
        union
        select cmt.tute_id from public.class_month_tutes cmt
         join public.post_cards c on c.class_id = cmt.class_id and c.batch_id = p_batch
         where cmt.month in (select distinct coalesce(r.content_month, m) from public.post_draft_rows r where r.draft_id = d.id)
      )), '[]'::jsonb) end
  );
end;
$$;

create or replace function public.post_draft_rows_page(
  p_draft uuid, p_filter text default 'all', p_card uuid default null, p_search text default null,
  p_after text default null, p_limit integer default 50, p_ids uuid[] default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  d public.post_drafts;
  lim integer := least(greatest(coalesce(p_limit, 50), 1), 5000);
  q text := nullif(trim(coalesce(p_search, '')), '');
  out jsonb;
begin
  if not public.has_page('post') then
    raise exception 'You are not allowed to see Speed Post drafts.' using errcode = '42501';
  end if;
  select * into d from public.post_drafts where id = p_draft;
  if d.id is null then
    raise exception 'Draft not found.' using errcode = 'P0001';
  end if;
  if coalesce(p_filter, 'all') not in ('all', 'issues', 'matches', 'homes', 'new', 'specials', 'holds', 'removed') then
    raise exception 'Unknown filter.' using errcode = 'P0001';
  end if;

  with card_rank as (
    select c.id, c.class_id is null as specials_card,
           lpad((row_number() over (order by c.created_at, c.id))::text, 4, '0') as rank
    from public.post_cards c where c.batch_id = d.batch_id
  ), keyed as (
    select r, cr.specials_card, cr.rank || lpad(r.source_row::text, 7, '0') || r.id::text as cursor
    from public.post_draft_rows r join card_rank cr on cr.id = r.card_id
    where r.draft_id = p_draft
      and (r.removed_at is not null) = (coalesce(p_filter, 'all') = 'removed')
      and (p_card is null or r.card_id = p_card)
      and (p_ids is null or r.id = any (p_ids))
      and (q is null or r.display_name ilike '%' || q || '%' or r.source ->> 'name' ilike '%' || q || '%'
           or r.phone1 like '%' || q || '%' or r.address ilike '%' || q || '%' or r.source ->> 'description' ilike '%' || q || '%')
  ), page as (
    select * from keyed k
    where (p_after is null or k.cursor > p_after) and public.post_row_in(k.r, p_filter, d.month, k.specials_card)
    order by k.cursor
    limit lim + 1
  )
  select jsonb_build_object(
    'rows', coalesce(jsonb_agg(jsonb_build_object(
      'id', (p.r).id, 'card_id', (p.r).card_id, 'source_row', (p.r).source_row, 'source', (p.r).source,
      'display_name', (p.r).display_name, 'address', (p.r).address, 'city', (p.r).city,
      'phone1', (p.r).phone1, 'phone2', (p.r).phone2,
      'content_month', to_char((p.r).content_month, 'YYYY-MM'), 'sets', (p.r).sets, 'new_student', (p.r).new_student,
      'issues', to_jsonb((p.r).issues), 'address_ok', (p.r).address_ok, 'edited', (p.r).edited,
      'hold_reason', (p.r).hold_reason, 'household', (p.r).household, 'extras_decision', (p.r).extras_decision,
      'stable', (p.r).recipient_key like 'id:%',
      'needs_fix', public.post_row_needs_fix(p.r),
      'matches', to_jsonb(public.post_row_matches(p.r)),
      'removed', (p.r).removed_at is not null,
      'twins', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'card_id', o.card_id) order by o.source_row, o.id)
                         from public.post_draft_rows o where o.id = any (public.post_row_twins(p.r))), '[]'::jsonb),
      'homes', to_jsonb(public.post_row_homes(p.r)),
      'choices', coalesce((select jsonb_agg(jsonb_build_object('action', x.action, 'tute_id', x.tute_id,
                                  'month', to_char(x.month, 'YYYY-MM'), 'qty', x.qty) order by x.created_at, x.id)
                           from public.post_draft_choices x where x.row_id = (p.r).id), '[]'::jsonb),
      'cursor', p.cursor) order by p.cursor) filter (where p.n <= lim), '[]'::jsonb),
    -- A page that came back full plus one has more after its last row.
    'next', case when count(*) > lim then max(p.cursor) filter (where p.n = lim) end)
  into out
  from (select page.*, row_number() over (order by page.cursor) as n from page) p;
  return out;
end;
$$;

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
      -- A row removed from a class is not a held row.
      select p.* from public.post_draft_plan(p_draft) p
      where p.kind <> 'hold' or not exists (select 1 from public.post_draft_rows x where x.id = p.row_id and x.removed_at is not null)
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
        'rows', (select count(*) from public.post_draft_rows where draft_id = p_draft and removed_at is null),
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
        c.removed_at is null and (c.edited or c.hold_reason is not null or c.household is not null
          or (c.address_ok and (up.source ->> 'address' is distinct from c.source ->> 'address'
                                or up.source ->> 'city' is distinct from c.source ->> 'city'))) as conflict
      from up join cur c on c.source_key = up.k
      where up.source is distinct from c.source
    ), removed as (
      select c.id, c.source_key as k, c.source_row, c.display_name as name,
        c.edited or c.hold_reason is not null or c.household is not null as conflict
      from cur c where c.removed_at is null and not exists (select 1 from up where up.k = c.source_key)
    )
    select jsonb_build_object(
      'card_id', u.card_id,
      'file_name', u.file_name,
      'revision', (select revision from public.post_drafts where id = p_draft),
      'added', coalesce((select jsonb_agg(jsonb_build_object('key', up.k, 'source_row', up.source_row, 'name', up.source ->> 'name',
                                  -- Same learner on another card of this draft? A person decides.
                                  'match', exists (select 1 from public.post_draft_rows o
                                                    where o.draft_id = p_draft and o.card_id <> u.card_id and o.source_key = up.k
                                                      and o.removed_at is null))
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
   where r.draft_id = p_draft and r.card_id = card.id and r.source_key not like 'one:%' and r.removed_at is null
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
    phone1, phone2, content_month, sets, new_student, issues,
    removed_at, removed_by, hold_reason)
  select p_draft, card.id, x.k, x.source_row, x.source,
    case when x.source ->> 'stable_key' <> '' then 'id:' || lower(x.source ->> 'stable_key') else 'row:' || gen_random_uuid() end,
    x.suggest ->> 'display_name', x.source ->> 'address', x.source ->> 'city',
    x.suggest ->> 'phone1', x.suggest ->> 'phone2', (x.suggest ->> 'content_month' || '-01')::date,
    (x.suggest ->> 'sets')::int, (x.suggest ->> 'new_student')::boolean,
    array(select jsonb_array_elements_text(x.suggest -> 'issues')),
    was.removed_at, was.removed_by, case when was.removed_at is not null then 'Removed from this class' end
  from pg_temp.post_up x
  -- Removed from this class in the month's last released draft: a top-up keeps it removed.
  left join lateral (
    select o.removed_at, o.removed_by from public.post_draft_rows o join public.post_drafts pd on pd.id = o.draft_id
     where pd.batch_id = d.batch_id and pd.month = d.month and pd.state = 'released'
       and o.card_id = card.id and o.source_key = x.k
     order by pd.created_at desc limit 1) was on true
  where not exists (select 1 from public.post_draft_rows r where r.draft_id = p_draft and r.card_id = card.id and r.source_key = x.k);
  get diagnostics n_added = row_count;

  -- The card's monthly list (read by Tute stock and the class totals) follows the draft.
  insert into public.post_month_lists as l (card_id, class_id, month, file_name, uploaded_by, uploaded_at)
  values (card.id, card.class_id, d.month, u.file_name, (select auth.uid()), now())
  on conflict (card_id, month) do update set
    file_name = excluded.file_name, uploaded_by = excluded.uploaded_by, uploaded_at = excluded.uploaded_at;
  n := public.post_draft_list_sync(p_draft, card.id);

  update public.post_drafts set revision = revision + 1, updated_at = now() where id = p_draft
  returning revision into d.revision;
  update public.post_uploads set applied_revision = d.revision where id = p_upload;

  perform public.write_activity('post.list_uploaded', 'post_card', card.id::text, null,
    'Replaced the ' || public.month_name(d.month) || ' Speed Post list for ' || card.name || ': ' || n || ' students',
    jsonb_build_object('draft_id', p_draft, 'card_id', card.id, 'added', n_added, 'changed', n_changed, 'removed', n_removed));
  return jsonb_build_object('revision', d.revision, 'added', n_added, 'changed', n_changed, 'removed', n_removed, 'repeat', false);
end;
$$;

revoke all on function public.post_row_twins(public.post_draft_rows) from public, anon, authenticated;
revoke all on function public.post_draft_list_sync(uuid, uuid) from public, anon, authenticated;
revoke all on function public.post_draft_rows_remove(uuid, uuid[]) from public, anon;
revoke all on function public.post_draft_rows_restore(uuid, uuid[]) from public, anon;
grant execute on function public.post_draft_rows_remove(uuid, uuid[]) to authenticated;
grant execute on function public.post_draft_rows_restore(uuid, uuid[]) to authenticated;
