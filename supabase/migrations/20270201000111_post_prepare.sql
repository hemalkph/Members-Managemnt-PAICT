-- =============================================================================
-- Prepare post reads (docs/SPEED_POST_SYSTEM_PLAN.md, Page 1). Safe to run more than once.
--
--   post_draft_overview    The month's draft, its cards with their sets and counts, free stock.
--   post_draft_rows_page   Review rows 50 at a time with a stable cursor, by filter, card, search or ids.
--   post_draft_confirm_clean  Confirm every unconfirmed address with nothing to fix, in one click.
--   match_checked / home_checked  Remember "not the same learner" and "separate parcels" answers,
--                          so a decided pair stops showing as a possible match.
-- =============================================================================

alter table public.post_draft_rows add column if not exists match_checked boolean not null default false;
alter table public.post_draft_rows add column if not exists home_checked boolean not null default false;

-- Issues that mean the address itself needs a person; anything else can be confirmed in bulk.
create or replace function public.post_row_needs_fix(p_row public.post_draft_rows)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select trim(p_row.address) = ''
      or p_row.issues && array['no-address', 'vague-city', 'short-phone', 'bad-phone', 'unprintable']::text[];
$$;

-- Rows on another card that may be the same learner: same first mobile, not yet decided.
create or replace function public.post_row_matches(p_row public.post_draft_rows)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(o.id order by o.source_row, o.id), '{}')
  from public.post_draft_rows o
  where o.draft_id = p_row.draft_id and o.id <> p_row.id and o.card_id <> p_row.card_id
    and o.recipient_key <> p_row.recipient_key and p_row.phone1 is not null and o.phone1 = p_row.phone1
    and not (o.match_checked and p_row.match_checked);
$$;

-- Other learners at the same address, not yet combined or kept apart.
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
    and public.post_address_key(o.address) = public.post_address_key(p_row.address);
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
    when 'matches' then cardinality(public.post_row_matches(p_row)) > 0
    when 'homes' then cardinality(public.post_row_homes(p_row)) > 0
    when 'new' then p_row.new_student
    when 'specials' then p_specials_card or p_row.sets > 1 or p_row.household is not null
                      or coalesce(p_row.content_month, p_month) <> p_month
                      or exists (select 1 from public.post_draft_choices x where x.row_id = p_row.id)
    when 'holds' then p_row.hold_reason is not null
    else false
  end;
$$;

-- -----------------------------------------------------------------------------
-- The month at a glance. Draft is null until someone starts preparing.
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
        'rows', (select count(*) from public.post_draft_rows r where r.draft_id = d.id and r.card_id = c.id),
        'new_students', (select count(*) from public.post_draft_rows r where r.draft_id = d.id and r.card_id = c.id and r.new_student),
        'new_pending', (select count(*) from public.post_draft_rows r where r.draft_id = d.id and r.card_id = c.id
                          and r.new_student and r.extras_decision is null and r.hold_reason is null),
        'held', (select count(*) from public.post_draft_rows r where r.draft_id = d.id and r.card_id = c.id and r.hold_reason is not null),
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
        'homes', count(*) filter (where cardinality(public.post_row_homes(r)) > 0),
        'issues', count(*) filter (where public.post_row_in(r, 'issues', m, false)),
        'new', count(*) filter (where r.new_student),
        'specials', count(*) filter (where public.post_row_in(r, 'specials', m, c.class_id is null)),
        'holds', count(*) filter (where r.hold_reason is not null))
      from public.post_draft_rows r join public.post_cards c on c.id = r.card_id
      where r.draft_id = d.id) end,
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

-- -----------------------------------------------------------------------------
-- Review rows in pages. p_after is the last row's cursor; up to 5,000 for an export.
-- -----------------------------------------------------------------------------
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
  if coalesce(p_filter, 'all') not in ('all', 'issues', 'matches', 'homes', 'new', 'specials', 'holds') then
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
-- Every unconfirmed address with nothing to fix, confirmed at once.
create or replace function public.post_draft_confirm_clean(p_draft uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  perform public.post_draft_lock(p_draft);
  update public.post_draft_rows r
     set address_ok = true, confirmed_by = (select auth.uid()), confirmed_at = now(), updated_at = now()
   where r.draft_id = p_draft and not r.address_ok and r.hold_reason is null and not public.post_row_needs_fix(r);
  get diagnostics n = row_count;
  if n > 0 then
    update public.post_drafts set revision = revision + 1, updated_at = now() where id = p_draft;
  end if;
  return n;
end;
$$;

-- The two review questions now remember their answer (bodies as in 20270130000109 otherwise).
create or replace function public.post_draft_same_learner(p_draft uuid, p_rows uuid[], p_same boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  rk text;
  n integer;
begin
  perform public.post_draft_lock(p_draft);
  if p_same then
    if (select count(*) from public.post_draft_rows where draft_id = p_draft and id = any (p_rows)) < 2 then
      raise exception 'Choose two or more rows of this draft.' using errcode = 'P0001';
    end if;
    select recipient_key into rk from public.post_draft_rows
     where draft_id = p_draft and id = any (p_rows)
     order by (recipient_key like 'id:%') desc, source_row, id limit 1;
    update public.post_draft_rows set recipient_key = rk, match_checked = true, updated_at = now()
     where draft_id = p_draft and id = any (p_rows);
  else
    update public.post_draft_rows set
      recipient_key = case when source ->> 'stable_key' <> '' then 'id:' || lower(source ->> 'stable_key') else 'row:' || id end,
      match_checked = true,
      updated_at = now()
    where draft_id = p_draft and id = any (p_rows);
  end if;
  get diagnostics n = row_count;
  perform public.post_draft_touch(p_draft);
  return n;
end;
$$;

create or replace function public.post_draft_household(p_draft uuid, p_rows uuid[], p_combine boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  perform public.post_draft_lock(p_draft);
  if p_combine and (select count(distinct recipient_key) from public.post_draft_rows
                     where draft_id = p_draft and id = any (p_rows)) < 2 then
    raise exception 'Choose two or more learners to share a parcel.' using errcode = 'P0001';
  end if;
  update public.post_draft_rows set
    home_checked = true,
    household = case when p_combine then (select min(id::text) from public.post_draft_rows where draft_id = p_draft and id = any (p_rows)) end,
    updated_at = now()
  where draft_id = p_draft and id = any (p_rows);
  get diagnostics n = row_count;
  perform public.post_draft_touch(p_draft);
  return n;
end;
$$;

revoke all on function public.post_row_needs_fix(public.post_draft_rows) from public, anon, authenticated;
revoke all on function public.post_row_matches(public.post_draft_rows) from public, anon, authenticated;
revoke all on function public.post_row_homes(public.post_draft_rows) from public, anon, authenticated;
revoke all on function public.post_row_in(public.post_draft_rows, text, date, boolean) from public, anon, authenticated;
revoke all on function public.post_draft_overview(uuid, date) from public, anon;
revoke all on function public.post_draft_rows_page(uuid, text, uuid, text, text, integer, uuid[]) from public, anon;
revoke all on function public.post_draft_confirm_clean(uuid) from public, anon;
grant execute on function public.post_draft_overview(uuid, date) to authenticated;
grant execute on function public.post_draft_rows_page(uuid, text, uuid, text, text, integer, uuid[]) to authenticated;
grant execute on function public.post_draft_confirm_clean(uuid) to authenticated;
