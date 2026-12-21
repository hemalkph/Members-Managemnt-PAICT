-- =============================================================================
-- Speed Post contents: what goes in each parcel, resolved in one place (docs/SPEED_POST_SYSTEM_PLAN.md).
-- Safe to run more than once. Nothing here reserves stock or changes rounds.
--
--   post_draft_sets     A card's own standard set for a content month (else the class schedule is used)
--                       and its new-student extras.
--   post_draft_choices  One row's own contents: only (Send only), add, exclude, final quantity.
--   post_omissions      Titles left out on purpose for a learner and month, so a top-up never restores them.
--   post_draft_rows     + the new-student decision and the extras it was made against.
--   post_drafts         + grouping: identical contents across cards, or each card apart.
-- =============================================================================

alter table public.post_drafts add column if not exists grouping text not null default 'contents';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'post_drafts_grouping_check') then
    alter table public.post_drafts add constraint post_drafts_grouping_check check (grouping in ('contents', 'card'));
  end if;
end $$;

alter table public.post_draft_rows add column if not exists extras_decision text;
alter table public.post_draft_rows add column if not exists extras_rev text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'post_draft_rows_extras_decision_check') then
    alter table public.post_draft_rows add constraint post_draft_rows_extras_decision_check
      check (extras_decision is null or extras_decision in ('apply', 'none'));
  end if;
end $$;

create table if not exists public.post_draft_sets (
  id       uuid primary key default gen_random_uuid(),
  draft_id uuid not null references public.post_drafts (id) on delete cascade,
  card_id  uuid not null references public.post_cards (id) on delete cascade,
  kind     text not null check (kind in ('base', 'extra')),
  -- Base sets are for one content month; extras are the card's, whatever the month.
  month    date check ((kind = 'base') = (month is not null) and (month is null or extract(day from month) = 1)),
  tute_id  uuid not null references public.class_tutes (id) on delete cascade,
  qty      integer not null default 1 check (qty between 1 and 10)
);
create unique index if not exists post_draft_sets_once
  on public.post_draft_sets (draft_id, card_id, kind, coalesce(month, '0001-01-01'::date), tute_id);

create table if not exists public.post_draft_choices (
  id         uuid primary key default gen_random_uuid(),
  row_id     uuid not null references public.post_draft_rows (id) on delete cascade,
  action     text not null check (action in ('only', 'add', 'exclude', 'final')),
  tute_id    uuid not null references public.class_tutes (id) on delete cascade,
  month      date check (month is null or extract(day from month) = 1),
  qty        integer check ((action = 'exclude') = (qty is null) and (qty is null or qty between 1 and 10)),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists post_draft_choices_once
  on public.post_draft_choices (row_id, action, tute_id, coalesce(month, '0001-01-01'::date));

create table if not exists public.post_omissions (
  student_key text not null,
  tute_id     uuid not null references public.class_tutes (id) on delete cascade,
  month       date not null check (extract(day from month) = 1),
  draft_id    uuid references public.post_drafts (id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (student_key, tute_id, month)
);

alter table public.post_draft_sets    enable row level security;
alter table public.post_draft_choices enable row level security;
alter table public.post_omissions     enable row level security;
revoke all on table public.post_draft_sets, public.post_draft_choices, public.post_omissions from anon, authenticated;

-- A fingerprint of the card's extras; a new-student decision made against older extras asks again.
create or replace function public.post_draft_extras_rev(p_draft uuid, p_card uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(md5(string_agg(s.tute_id::text || ':' || s.qty, ',' order by s.tute_id)), '')
  from public.post_draft_sets s
  where s.draft_id = p_draft and s.card_id = p_card and s.kind = 'extra';
$$;

-- -----------------------------------------------------------------------------
-- The resolver. One row per item due, per hold, per blocker and per learner with nothing due.
--   kind item:  parcel_key, recipient_key, tute, content month, qty (extra_qty of it is extras)
--   kind hold:  issue = the hold reason
--   kind issue: issue = address | month | extras-pending | empty-set | qty-range | qty-differs | prior-qty | choice-stale
--   kind done:  everything this learner is owed was already posted or left out on purpose
--   kind set:   a row's base set (issue = its fingerprint, qty = sets per parcel), for counting base sets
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
    select l.id, x.tute_id, coalesce(x.month, l.cm) as month, x.qty
    from live l join public.post_draft_choices x on x.row_id = l.id and x.action = 'only'
    union all
    select l.id, s.tute_id, l.cm, s.qty
    from live l join public.post_draft_sets s on s.draft_id = p_draft and s.card_id = l.card_id and s.kind = 'base' and s.month = l.cm
    where not l.has_only
    union all
    select l.id, t.tute_id, l.cm, 1
    from live l join public.class_month_tutes t on t.class_id = l.class_id and t.month = l.cm
    where not l.has_only
      and not exists (select 1 from public.post_draft_sets s
                       where s.draft_id = p_draft and s.card_id = l.card_id and s.kind = 'base' and s.month = l.cm)
  ), base as (
    select b.id, b.tute_id, b.month,
           coalesce((select f.qty from public.post_draft_choices f
                      where f.row_id = b.id and f.action = 'final' and f.tute_id = b.tute_id), b.qty * l.sets) as qty
    from base0 b join live l on l.id = b.id
    where not exists (select 1 from public.post_draft_choices e where e.row_id = b.id and e.action = 'exclude' and e.tute_id = b.tute_id)
  ), extras as (
    select l.id, s.tute_id, l.cm as month, s.qty
    from live l join public.post_draft_sets s on s.draft_id = p_draft and s.card_id = l.card_id and s.kind = 'extra'
    where l.new_student and not l.individual and l.extras_decision = 'apply'
      and l.extras_rev = public.post_draft_extras_rev(p_draft, l.card_id)
    union all
    select l.id, x.tute_id, coalesce(x.month, l.cm), x.qty
    from live l join public.post_draft_choices x on x.row_id = l.id and x.action = 'add'
  ), per_learner as (
    -- A title shared by two of a learner's cards for the same month goes once; extras go on top.
    select coalesce(b.recipient_key, e.recipient_key) as recipient_key,
           coalesce(b.tute_id, e.tute_id) as tute_id,
           coalesce(b.month, e.month) as month,
           coalesce(b.qty, 0) + coalesce(e.qty, 0) as qty,
           coalesce(e.qty, 0) as extra_qty,
           coalesce(b.differs, false) as differs
    from (select l.recipient_key, b.tute_id, b.month, max(b.qty) as qty, count(distinct b.qty) > 1 as differs
          from base b join live l on l.id = b.id group by 1, 2, 3) b
    full join (select l.recipient_key, e.tute_id, e.month, max(e.qty) as qty
               from extras e join live l on l.id = e.id group by 1, 2, 3) e
      on e.recipient_key = b.recipient_key and e.tute_id = b.tute_id and e.month = b.month
  ), due as (
    select p.*,
           (select sum(pi.qty)::int from public.post_parcel_items pi
             where pi.active and pi.student_key = p.recipient_key and pi.tute_id = p.tute_id and pi.month = p.month) as prior_qty,
           exists (select 1 from public.post_omissions o
                    where o.student_key = p.recipient_key and o.tute_id = p.tute_id and o.month = p.month) as omitted
    from per_learner p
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
-- The preview: totals, trays (identical-contents groups in packing order), pick list, holds and blockers.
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
    with res as (
      select * from public.post_draft_resolve(p_draft)
    ), items as (
      select * from res where kind = 'item'
    ), card_rank as (
      select c.id, row_number() over (order by c.created_at, c.id) as rank, c.class_id
      from public.post_cards c where c.batch_id = d.batch_id
    ), parcel_rows as (
      -- Every live row behind a parcel (a learner's rows on several cards, a household's learners).
      select distinct i.parcel_key, r.id, r.card_id, r.sets, r.source_row, r.recipient_key,
             exists (select 1 from public.post_draft_choices x where x.row_id = r.id) as individual
      from items i
      join public.post_draft_rows r on r.draft_id = p_draft and r.recipient_key = i.recipient_key and r.hold_reason is null
    ), parcels as (
      select i.parcel_key,
             string_agg(t.tute_id::text || 'x' || t.qty, ',' order by t.tute_id) as sig,
             count(*) as titles,
             sum(t.qty) as books
      from (select parcel_key, tute_id, sum(qty) as qty from items group by 1, 2) t
      join (select distinct parcel_key from items) i on i.parcel_key = t.parcel_key
      group by i.parcel_key
    ), parcel_info as (
      select p.*,
        (select count(distinct pr.recipient_key) > 1 or count(distinct pr.card_id) > 1 or bool_or(pr.sets > 1) or bool_or(pr.individual)
                or bool_or(cr.class_id is null)
           from parcel_rows pr join card_rank cr on cr.id = pr.card_id where pr.parcel_key = p.parcel_key)
        or exists (select 1 from items i where i.parcel_key = p.parcel_key and i.month <> d.month) as special,
        (select string_agg(distinct pr.card_id::text, ',') from parcel_rows pr where pr.parcel_key = p.parcel_key) as cards,
        (select min(cr.rank) from parcel_rows pr join card_rank cr on cr.id = pr.card_id where pr.parcel_key = p.parcel_key) as rank,
        (select min(pr.source_row) from parcel_rows pr where pr.parcel_key = p.parcel_key) as first_row
      from parcels p
    ), grouped as (
      select case when special then 'special:' || parcel_key
                  when d.grouping = 'card' then sig || '|' || cards
                  else sig end as gkey,
             special, count(*) as n, sum(books) as books, min(rank) as rank, max(titles) as titles, min(first_row) as first_row,
             min(sig) as sig
      from parcel_info group by 1, 2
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
      'grouping', d.grouping,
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
          'key', gkey, 'kind', case when special then 'special' else 'bulk' end,
          'parcels', n, 'books', books, 'titles', titles)
          order by special, rank, case when special then 0 else titles end, first_row, sig) from grouped), '[]'::jsonb),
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
-- Writers. Each bumps the draft revision so a stale review is noticed.
-- -----------------------------------------------------------------------------
create or replace function public.post_draft_touch(p_draft uuid)
returns integer
language sql
security definer
set search_path = ''
as $$
  update public.post_drafts set revision = revision + 1, updated_at = now() where id = p_draft returning revision;
$$;

-- Replace a card's base set for a content month, or its new-student extras (month null). Empty items clear it.
create or replace function public.post_draft_set_save(p_draft uuid, p_card uuid, p_kind text, p_month date, p_items jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.post_drafts;
  m date := date_trunc('month', p_month)::date;
begin
  d := public.post_draft_lock(p_draft);
  if not exists (select 1 from public.post_cards where id = p_card and batch_id = d.batch_id) then
    raise exception 'This card is not in the draft''s batch.' using errcode = 'P0001';
  end if;
  if p_kind not in ('base', 'extra') or (p_kind = 'base') <> (m is not null) then
    raise exception 'A standard set needs its month; extras have none.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(coalesce(p_items, '[]')) <> 'array' or jsonb_array_length(coalesce(p_items, '[]')) > 50 then
    raise exception 'Choose at most 50 tutes.' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_items, '[]')) x
              where not exists (select 1 from public.class_tutes t where t.id::text = x ->> 'tute_id')) then
    raise exception 'Tute not found.' using errcode = 'P0001';
  end if;
  delete from public.post_draft_sets
   where draft_id = p_draft and card_id = p_card and kind = p_kind and month is not distinct from m;
  insert into public.post_draft_sets (draft_id, card_id, kind, month, tute_id, qty)
  select distinct on (x ->> 'tute_id') p_draft, p_card, p_kind, m, (x ->> 'tute_id')::uuid, coalesce((x ->> 'qty')::int, 1)
  from jsonb_array_elements(coalesce(p_items, '[]')) x;
  return public.post_draft_touch(p_draft);
end;
$$;

-- Replace one row's own contents. [{action: only|add|exclude|final, tute_id, month?: 'YYYY-MM', qty?}]. Empty resets to the class set.
create or replace function public.post_draft_choice_save(p_row uuid, p_items jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.post_draft_rows;
begin
  select * into r from public.post_draft_rows where id = p_row;
  if r.id is null then
    if not public.has_page('post', true) then
      raise exception 'You are not allowed to prepare Speed Post.' using errcode = '42501';
    end if;
    raise exception 'Row not found.' using errcode = 'P0001';
  end if;
  perform public.post_draft_lock(r.draft_id);
  if jsonb_typeof(coalesce(p_items, '[]')) <> 'array' or jsonb_array_length(coalesce(p_items, '[]')) > 50 then
    raise exception 'Choose at most 50 tutes.' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_items, '[]')) x
              where coalesce(x ->> 'action', '') not in ('only', 'add', 'exclude', 'final')
                 or not exists (select 1 from public.class_tutes t where t.id::text = x ->> 'tute_id')
                 or (x ->> 'action' <> 'exclude' and coalesce(x ->> 'qty', '') !~ '^[0-9]{1,2}$')
                 or (x ->> 'action' <> 'exclude' and (x ->> 'qty')::int not between 1 and 10)
                 or coalesce(x ->> 'month', '') !~ '^([0-9]{4}-[0-9]{2})?$') then
    raise exception 'Each tute needs an action and 1 to 10 copies.' using errcode = 'P0001';
  end if;
  delete from public.post_draft_choices where row_id = p_row;
  insert into public.post_draft_choices (row_id, action, tute_id, month, qty, created_by)
  select distinct on (x ->> 'action', x ->> 'tute_id', coalesce(x ->> 'month', ''))
    p_row, x ->> 'action', (x ->> 'tute_id')::uuid, (nullif(x ->> 'month', '') || '-01')::date,
    case when x ->> 'action' <> 'exclude' then (x ->> 'qty')::int end, (select auth.uid())
  from jsonb_array_elements(coalesce(p_items, '[]')) x;
  return public.post_draft_touch(r.draft_id);
end;
$$;

-- Apply the card's extras to the chosen new students, or none. Only the rows given; later ones stay pending.
create or replace function public.post_draft_extras_decide(p_draft uuid, p_rows uuid[], p_apply boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  perform public.post_draft_lock(p_draft);
  update public.post_draft_rows r set
    extras_decision = case when p_apply then 'apply' else 'none' end,
    extras_rev = case when p_apply then public.post_draft_extras_rev(p_draft, r.card_id) end,
    updated_at = now()
  where r.draft_id = p_draft and r.id = any (p_rows) and r.new_student;
  get diagnostics n = row_count;
  perform public.post_draft_touch(p_draft);
  return n;
end;
$$;

-- Is this the same learner? Rows confirmed as one learner share their recipient (a Student ID wins).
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
    update public.post_draft_rows set recipient_key = rk, updated_at = now()
     where draft_id = p_draft and id = any (p_rows) and recipient_key <> rk;
  else
    update public.post_draft_rows set
      recipient_key = case when source ->> 'stable_key' <> '' then 'id:' || lower(source ->> 'stable_key') else 'row:' || id end,
      updated_at = now()
    where draft_id = p_draft and id = any (p_rows);
  end if;
  get diagnostics n = row_count;
  perform public.post_draft_touch(p_draft);
  return n;
end;
$$;

-- Should they share one parcel? Different learners at one home are combined only when someone says so.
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
    household = case when p_combine then (select min(id::text) from public.post_draft_rows where draft_id = p_draft and id = any (p_rows)) end,
    updated_at = now()
  where draft_id = p_draft and id = any (p_rows);
  get diagnostics n = row_count;
  perform public.post_draft_touch(p_draft);
  return n;
end;
$$;

create or replace function public.post_draft_grouping(p_draft uuid, p_grouping text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.post_draft_lock(p_draft);
  if p_grouping not in ('contents', 'card') then
    raise exception 'Unknown grouping.' using errcode = 'P0001';
  end if;
  update public.post_drafts set grouping = p_grouping where id = p_draft;
  return public.post_draft_touch(p_draft);
end;
$$;

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke all on function public.post_draft_extras_rev(uuid, uuid) from public, anon, authenticated;
revoke all on function public.post_draft_resolve(uuid) from public, anon, authenticated;
revoke all on function public.post_draft_touch(uuid) from public, anon, authenticated;
revoke all on function public.post_draft_preview(uuid) from public, anon;
revoke all on function public.post_draft_set_save(uuid, uuid, text, date, jsonb) from public, anon;
revoke all on function public.post_draft_choice_save(uuid, jsonb) from public, anon;
revoke all on function public.post_draft_extras_decide(uuid, uuid[], boolean) from public, anon;
revoke all on function public.post_draft_same_learner(uuid, uuid[], boolean) from public, anon;
revoke all on function public.post_draft_household(uuid, uuid[], boolean) from public, anon;
revoke all on function public.post_draft_grouping(uuid, text) from public, anon;
grant execute on function public.post_draft_preview(uuid) to authenticated;
grant execute on function public.post_draft_set_save(uuid, uuid, text, date, jsonb) to authenticated;
grant execute on function public.post_draft_choice_save(uuid, jsonb) to authenticated;
grant execute on function public.post_draft_extras_decide(uuid, uuid[], boolean) to authenticated;
grant execute on function public.post_draft_same_learner(uuid, uuid[], boolean) to authenticated;
grant execute on function public.post_draft_household(uuid, uuid[], boolean) to authenticated;
grant execute on function public.post_draft_grouping(uuid, text) to authenticated;
