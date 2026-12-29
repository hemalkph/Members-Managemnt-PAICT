-- =============================================================================
-- Speed Post rounds: several rounds of one month at the same time. Safe to run more than once.
-- Run after 20270223000133.
--
-- A second round could already be opened while the first was packing, but a student without a Student ID
-- was a new person in every list, so anyone in both lists got the same tutes twice.
--
--   round_no               Round 1, 2, 3 of a batch's month. A cancelled round keeps its number, because
--                          its labels may already be printed.
--   post_month_rounds      The month's rounds with what is left on each, for the tabs above the sheet.
--   post_draft_release     A new round starts with the packing team of the round before it.
--   post_prior_row         The same student in an earlier round: the same Student ID, or the same name and
--                          first mobile. A new list takes over that student's key and reviewed label.
--   also / kept_apart      A person's answer to "Is this the same student?": keys of earlier rounds that
--                          are this student too, and keys that are somebody else.
--   post_draft_resolve     Counts what was sent under every key of a student, raises 'sent-before' when a
--                          student may be in an earlier round, and asks nothing about a student who has
--                          everything already.
--   post_draft_earlier     Who is in an earlier round already, and the earlier label for each question.
--   post_draft_list_sync   The month's list holds the students of every round, each once.
--   post_top_up_remove     Also removes a round that has students, and post_top_up_restore brings it back.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Round numbers
-- -----------------------------------------------------------------------------
alter table public.post_rounds add column if not exists round_no integer;
update public.post_rounds r set round_no = x.n
  from (select id, row_number() over (partition by batch_id, month order by created_at, id) as n from public.post_rounds) x
 where x.id = r.id and r.round_no is null;
alter table public.post_rounds alter column round_no set not null;
create unique index if not exists post_rounds_number_unique on public.post_rounds (batch_id, month, round_no);

create or replace function public.post_round_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The same lock as a release, so two rounds never get one number.
  perform pg_advisory_xact_lock(hashtext('post-round:' || new.batch_id || ':' || new.month));
  new.round_no := (select coalesce(max(round_no), 0) + 1 from public.post_rounds where batch_id = new.batch_id and month = new.month);
  return new;
end;
$$;
drop trigger if exists post_rounds_number on public.post_rounds;
create trigger post_rounds_number before insert on public.post_rounds
  for each row execute function public.post_round_number();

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
    'pilot', r.draft_id is not null, 'status', r.status, 'round_no', r.round_no, 'batch_id', r.batch_id)
  from public.post_rounds r where r.id = p_round;
$$;

-- The month's rounds and what is left on each, for the tabs above the sheet. Packing staff get only their own.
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
      filter (where r.status <> 'cancelled'), '[]'::jsonb))
  from public.post_rounds r
  cross join lateral (
    select count(*) as parcels, count(*) filter (where pp.status = 'planned') as to_pack,
           count(*) filter (where pp.applied_rev is distinct from pp.label_rev) as to_label
    from public.post_parcels pp where pp.round_id = r.id and pp.status <> 'void'
  ) p
  where r.batch_id = p_batch and r.month = p_month
    and (public.has_page('post') or public.post_duty(r.id, 'pack') or public.post_duty(r.id, 'label'));
$$;

create or replace function public.post_my_rounds()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(x order by x ->> 'month' desc, x ->> 'round_no', x ->> 'id'), '[]'::jsonb)
  from (
    select jsonb_build_object('id', r.id, 'month', to_char(r.month, 'YYYY-MM'), 'round_no', r.round_no, 'status', r.status,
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
    group by r.id, r.month, r.round_no, r.status, b.name
  ) y;
$$;

-- -----------------------------------------------------------------------------
-- 2. The same student in an earlier round
-- -----------------------------------------------------------------------------
alter table public.post_draft_rows add column if not exists also text[] not null default '{}';
alter table public.post_draft_rows add column if not exists kept_apart text[] not null default '{}';

-- Name and first mobile, however they are typed. Null without a full number: a name alone is not a person.
create or replace function public.post_person_key(p_source jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when length(regexp_replace(coalesce(p_source ->> 'mobile1', ''), '\D', '', 'g')) >= 9
               and public.post_address_key(p_source ->> 'name') <> ''
              then public.post_address_key(p_source ->> 'name') || '|' || right(regexp_replace(p_source ->> 'mobile1', '\D', '', 'g'), 9) end;
$$;
create index if not exists post_draft_rows_person_idx on public.post_draft_rows (public.post_person_key(source));
create index if not exists post_draft_rows_source_key_idx on public.post_draft_rows (source_key);

-- This student's row in the batch's earlier rounds: the same class first, then the newest round.
create or replace function public.post_prior_row(
  p_batch uuid, p_draft uuid, p_card uuid, p_key text, p_source jsonb, p_same_card boolean default false
)
returns setof public.post_draft_rows
language sql
stable
security definer
set search_path = ''
as $$
  select o.*
  from (
    select x.* from public.post_draft_rows x where p_key like 'id:%' and x.source_key = p_key
    union all
    select x.* from public.post_draft_rows x
     where public.post_person_key(x.source) = (select public.post_person_key(p_source))
       -- Two different Student IDs are two students, whatever their name and number.
       and (coalesce(x.source ->> 'stable_key', '') = '' or coalesce(p_source ->> 'stable_key', '') = '')
  ) o
  join public.post_drafts pd on pd.id = o.draft_id and pd.batch_id = p_batch and pd.id <> p_draft and pd.state = 'released'
  join public.post_rounds ro on ro.id = pd.round_id and ro.status <> 'cancelled'
  where o.source_key not like 'one:%' and (o.card_id = p_card or not p_same_card)
  order by o.card_id = p_card desc, o.source_key = p_key desc, pd.created_at desc, o.source_row, o.id
  limit 1;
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

  -- A student of an earlier round keeps their key, and what a person fixed on their label where the file still
  -- says the same. Class month, sets and extras are this month's answers only.
  insert into public.post_draft_rows (
    draft_id, card_id, source_key, source_row, source, recipient_key, also, kept_apart, match_checked,
    display_name, address, city, address_ok, confirmed_by, confirmed_at, phone1, phone2,
    content_month, sets, new_student, extras_decision, extras_rev, issues,
    removed_at, removed_by, hold_reason)
  select p_draft, card.id, x.k, x.source_row, x.source,
    coalesce(was.recipient_key,
             case when x.source ->> 'stable_key' <> '' then 'id:' || lower(x.source ->> 'stable_key') else 'row:' || gen_random_uuid() end),
    coalesce(was.also, '{}'), coalesce(was.kept_apart, '{}'), coalesce(same.class_month and was.match_checked, false),
    case when same.name then was.display_name else x.suggest ->> 'display_name' end,
    case when same.home then was.address else x.source ->> 'address' end,
    case when same.home then was.city else x.source ->> 'city' end,
    coalesce(same.home and was.address_ok, false),
    case when same.home and was.address_ok then was.confirmed_by end,
    case when same.home and was.address_ok then was.confirmed_at end,
    case when was.source ->> 'mobile1' = x.source ->> 'mobile1' then was.phone1 else x.suggest ->> 'phone1' end,
    case when was.source ->> 'mobile2' = x.source ->> 'mobile2' then was.phone2 else x.suggest ->> 'phone2' end,
    case when same.paid then was.content_month else (x.suggest ->> 'content_month' || '-01')::date end,
    case when same.paid then was.sets else (x.suggest ->> 'sets')::int end,
    case when same.paid then was.new_student else (x.suggest ->> 'new_student')::boolean end,
    case when same.paid then was.extras_decision end,
    case when same.paid then was.extras_rev end,
    array(select jsonb_array_elements_text(x.suggest -> 'issues')),
    gone.removed_at, gone.removed_by, case when gone.removed_at is not null then 'Removed from this class' end
  from pg_temp.post_up x
  left join lateral public.post_prior_row(d.batch_id, p_draft, card.id, x.k, x.source) was on true
  left join lateral (
    select was.source ->> 'name' = x.source ->> 'name' as name,
           was.source ->> 'address' = x.source ->> 'address' and was.source ->> 'city' = x.source ->> 'city' as home,
           z.class_month, z.class_month and was.source ->> 'description' = x.source ->> 'description' as paid
    from (select was.card_id = card.id and exists (select 1 from public.post_drafts pd where pd.id = was.draft_id and pd.month = d.month) as class_month) z
  ) same on true
  -- Removed from this class in the month's last released draft: a later round keeps it removed.
  left join lateral (
    select o.removed_at, o.removed_by from public.post_draft_rows o join public.post_drafts pd on pd.id = o.draft_id
     where pd.batch_id = d.batch_id and pd.month = d.month and pd.state = 'released'
       and o.card_id = card.id and o.source_key = x.k
     order by pd.created_at desc limit 1) gone on true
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

-- One learner, or not. Keys that already have parcels are never forgotten, so an answer can't post anything twice.
create or replace function public.post_draft_same_learner(p_draft uuid, p_rows uuid[], p_same boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.post_drafts;
  rk text;
  n integer;
begin
  d := public.post_draft_lock(p_draft);
  if p_same then
    if (select count(*) from public.post_draft_rows where draft_id = p_draft and id = any (p_rows)) < 2 then
      raise exception 'Choose two or more rows of this draft.' using errcode = 'P0001';
    end if;
    select recipient_key into rk from public.post_draft_rows r
     where draft_id = p_draft and id = any (p_rows)
     order by exists (select 1 from public.post_parcel_items pi where pi.active and pi.student_key = r.recipient_key) desc,
              (recipient_key like 'id:%') desc, source_row, id limit 1;
    update public.post_draft_rows set
      recipient_key = rk,
      also = array(select distinct k from unnest(also || recipient_key) k where k <> rk),
      match_checked = true, updated_at = now()
     where draft_id = p_draft and id = any (p_rows);
  else
    update public.post_draft_rows r set
      recipient_key = coalesce(p.recipient_key, case when r.source ->> 'stable_key' <> '' then 'id:' || lower(r.source ->> 'stable_key') else 'row:' || r.id end),
      also = coalesce(p.also, '{}'),
      match_checked = true,
      updated_at = now()
    from (select x.id, was.recipient_key, was.also
            from public.post_draft_rows x
            left join lateral public.post_prior_row(d.batch_id, p_draft, x.card_id, x.source_key, x.source, true) was on true
           where x.draft_id = p_draft and x.id = any (p_rows)) p
    where r.draft_id = p_draft and r.id = p.id;
  end if;
  get diagnostics n = row_count;
  perform public.post_draft_touch(p_draft);
  return n;
end;
$$;

-- "Is this the same student?" Yes counts what the earlier key was sent, no stops the question, null takes the answer back.
create or replace function public.post_draft_sent_before(p_row uuid, p_key text, p_same boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.post_draft_rows;
  d public.post_drafts;
  c uuid;
begin
  select * into r from public.post_draft_rows where id = p_row;
  if r.id is null then
    if not public.has_page('post', true) then
      raise exception 'You are not allowed to prepare Speed Post.' using errcode = '42501';
    end if;
    raise exception 'Row not found.' using errcode = 'P0001';
  end if;
  d := public.post_draft_lock(r.draft_id);
  if p_key is null or p_key = r.recipient_key or not exists (
      select 1 from public.post_parcel_items pi join public.post_parcels pp on pp.id = pi.parcel_id
        join public.post_rounds ro on ro.id = pp.round_id
       where pi.student_key = p_key and ro.batch_id = d.batch_id) then
    raise exception 'That student is not in an earlier round. Refresh the page.' using errcode = 'P0001';
  end if;
  update public.post_draft_rows set
    also = case when p_same then array_append(array_remove(also, p_key), p_key) else array_remove(also, p_key) end,
    kept_apart = case when not p_same then array_append(array_remove(kept_apart, p_key), p_key) else array_remove(kept_apart, p_key) end,
    updated_at = now()
  where draft_id = d.id and recipient_key = r.recipient_key;
  for c in select distinct card_id from public.post_draft_rows where draft_id = d.id and recipient_key = r.recipient_key loop
    perform public.post_draft_list_sync(d.id, c);
  end loop;
  return public.post_draft_touch(d.id);
end;
$$;

create or replace function public.post_draft_resolve(p_draft uuid)
returns table (
  kind text, row_id uuid, recipient_key text, parcel_key text, card_id uuid,
  tute_id uuid, month date, qty integer, extra_qty integer, issue text
)
language sql
stable
security definer
set search_path = ''
-- Without this it compares every row with every other (migration 115).
set enable_nestloop = off
as $$
  with d as (
    select * from public.post_drafts where id = p_draft
  ), rws as (
    select r.id, r.recipient_key, r.card_id, r.sets, r.new_student, r.extras_decision, r.extras_rev,
           r.hold_reason, r.address_ok, r.issues, r.content_month, r.source_row,
           coalesce(r.content_month, d.month) as cm, c.class_id,
           r.also, r.kept_apart, r.phone1, r.source_key, r.display_name, r.address,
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
  ), known as (
    -- Every key this student has had parcels under.
    select l.recipient_key, array_agg(distinct k.key) as keys
    from live l cross join lateral unnest(l.recipient_key || l.also) k(key) group by l.recipient_key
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
             where pi.active and pi.student_key = any (n.keys) and pi.tute_id = p.tute_id and pi.month = p.month) as prior_qty,
           exists (select 1 from public.post_omissions o
                    where o.student_key = any (n.keys) and o.tute_id = p.tute_id and o.month = p.month) as remembered
    from per_learner p join known n on n.recipient_key = p.recipient_key
  ), due as (
    -- A title left out on purpose stays out unless someone chose it again for this learner and month.
    select d.recipient_key, d.tute_id, d.month,
           case when d.remembered and d.chosen > 0 then d.chosen else d.qty end as qty,
           case when d.remembered and d.chosen > 0 then least(d.extra_qty, d.chosen) else d.extra_qty end as extra_qty,
           d.differs, d.prior_qty, d.remembered and d.chosen = 0 as omitted
    from due0 d
  ), finished as (
    -- Nothing left to send: there is no parcel, so nothing on its label needs a person.
    select x.recipient_key from due x group by x.recipient_key having bool_and(x.prior_qty is not null or x.omitted)
  ), earlier as (
    -- Students of the batch's other rounds who were sent something of a month that is due now.
    select o.recipient_key, o.phone1, public.post_address_key(o.display_name) as name_key, public.post_address_key(o.address) as home_key, pd.created_at
    from d
    join public.post_drafts pd on pd.batch_id = d.batch_id and pd.id <> d.id and pd.state = 'released'
    join public.post_rounds ro on ro.id = pd.round_id and ro.status <> 'cancelled'
    join public.post_draft_rows o on o.draft_id = pd.id and o.hold_reason is null
    where o.recipient_key in (select pi.student_key from public.post_parcel_items pi where pi.active and pi.month in (select x.month from due x))
  ), asked as (
    select l.*, public.post_address_key(l.display_name) as name_key, public.post_address_key(l.address) as home_key
    from live l where l.source_key not like 'one:%'
  ), unsure as (
    -- May be a student of an earlier round under another name or number, about to be sent the same tute again.
    select distinct on (h.recipient_key) h.recipient_key, h.id, h.earlier_key
    from (
      select a.id, a.recipient_key, a.kept_apart, e.recipient_key as earlier_key, a.name_key = e.name_key as same_name, e.created_at
      from asked a join earlier e on e.phone1 = a.phone1
      union all
      select a.id, a.recipient_key, a.kept_apart, e.recipient_key, true, e.created_at
      from asked a join earlier e on e.name_key = a.name_key and e.home_key = a.home_key
      where a.name_key <> '' and a.home_key <> ''
    ) h
    join due x on x.recipient_key = h.recipient_key and x.prior_qty is null and not x.omitted
    join public.post_parcel_items pi on pi.active and pi.student_key = h.earlier_key and pi.tute_id = x.tute_id and pi.month = x.month
    where h.earlier_key <> h.recipient_key and h.earlier_key <> all (h.kept_apart)
    order by h.recipient_key, h.same_name desc, h.created_at desc, h.earlier_key, h.id
  ), issues as (
    select l.id, 'address'::text as issue from live l
     where not l.address_ok and not exists (select 1 from finished f where f.recipient_key = l.recipient_key)
    union all
    select l.id, 'month' from live l where l.content_month is null and 'ambiguous-month' = any (l.issues)
    union all
    select l.id, 'extras-pending' from live l
     where l.new_student and not l.individual
       and (l.extras_decision is null
            or (l.extras_decision = 'apply' and l.extras_rev is distinct from public.post_draft_extras_rev(p_draft, l.card_id)
                -- Decided in the round that sent them.
                and not exists (select 1 from finished f where f.recipient_key = l.recipient_key)))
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
  -- The recipient is the earlier one this row may be.
  select 'issue', u.id, u.earlier_key, null, null, null, null, null, null, 'sent-before' from unsure u
  union all
  select 'set', l.id, l.recipient_key, null, l.card_id, null, null, l.sets, null, b.sig
  from live l
  join (select b0.id, string_agg(b0.tute_id::text || ':' || b0.month || ':' || b0.qty, ',' order by b0.tute_id, b0.month) as sig
        from base0 b0 group by b0.id) b on b.id = l.id
  union all
  select 'done', g.first_row, g.recipient_key, g.pkey, g.first_card, null, null, null, null, null
  from learner g join finished f on f.recipient_key = g.recipient_key;
$$;

-- For the page: rows with a parcel in an earlier round, and the earlier label for every 'sent-before' question.
--   covered  nothing more is sent for this row
--   more     the student still gets something in this round (they joined another class)
create or replace function public.post_draft_earlier(p_draft uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set enable_nestloop = off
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
      select * from public.post_draft_resolve(p_draft)
    ), posted as materialized (
      select distinct pi.student_key, pi.month, ro.id as round_id, ro.round_no, ro.month as round_month, ro.created_at,
             pp.id as parcel_id, pp.tray, pp.slot, pp.full_name, pp.address, pp.city, pp.phone1, pp.phone2
      from public.post_rounds ro
      join public.post_parcels pp on pp.round_id = ro.id
      join public.post_parcel_items pi on pi.parcel_id = pp.id and pi.active
      where ro.batch_id = d.batch_id and ro.status <> 'cancelled'
    ), keys as (
      select r.id, r.recipient_key, r.new_student, coalesce(r.content_month, d.month) as cm, k.key
      from public.post_draft_rows r cross join lateral unnest(r.recipient_key || r.also) k(key)
      where r.draft_id = p_draft and r.hold_reason is null
    ), sent as (
      select distinct on (k.id) k.id, k.recipient_key, k.new_student, p.round_no, p.round_month, p.tray, p.slot
      from keys k join posted p on p.student_key = k.key
      where p.month = k.cm or p.round_month = d.month
      order by k.id, p.round_month = d.month desc, p.created_at desc, p.parcel_id
    ), due as (
      -- A row still to send has one of its own class tutes, or a new student's extras, among what is due.
      select i.recipient_key, s.row_id, bool_or(position(i.tute_id::text || ':' || i.month in s.issue) > 0) as own, bool_or(i.extra_qty > 0) as extra
      from res i left join res s on s.kind = 'set' and s.recipient_key = i.recipient_key
      where i.kind = 'item' group by 1, 2
    )
    select jsonb_build_object(
      'sent', coalesce((
        select jsonb_agg(jsonb_build_object(
          'row_id', s.id, 'round_no', s.round_no, 'month', to_char(s.round_month, 'YYYY-MM'), 'tray', s.tray, 'slot', s.slot,
          'more', w.recipient_key is not null,
          'covered', w.recipient_key is null or not (coalesce(u.own, false) or (s.new_student and coalesce(u.extra, false)))) order by s.id)
        from sent s
        left join (select distinct recipient_key from due) w on w.recipient_key = s.recipient_key
        left join due u on u.row_id = s.id), '[]'::jsonb),
      'ask', coalesce((
        select jsonb_agg(jsonb_build_object(
          'row_id', q.row_id, 'key', q.recipient_key, 'round_no', q.round_no, 'month', to_char(q.round_month, 'YYYY-MM'),
          'tray', q.tray, 'slot', q.slot, 'name', q.full_name, 'address', q.address, 'city', q.city, 'phone1', q.phone1, 'phone2', q.phone2)
          order by q.row_id)
        from (select distinct on (i.row_id) i.row_id, i.recipient_key, p.*
                from res i join posted p on p.student_key = i.recipient_key
               where i.kind = 'issue' and i.issue = 'sent-before'
               order by i.row_id, p.round_month = d.month desc, p.created_at desc, p.parcel_id) q), '[]'::jsonb))
  );
end;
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
  linked boolean := public.post_stock_link();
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

  -- Enough free copies (only while linked to Tute stock)? Lock the tutes in ID order so two releases can't take the same copies.
  for t in
    select r.tute_id, ct.name, sum(r.qty)::integer as needed
    from pg_temp.post_release r join public.class_tutes ct on ct.id = r.tute_id
    where r.kind = 'item' and linked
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

  insert into public.post_rounds (batch_id, month, kind, created_by, draft_id, request_id, grouping, uses_stock)
  values (d.batch_id, d.month, d.kind, (select auth.uid()), p_draft, p_request, d.grouping, linked)
  returning id into rid;

  -- The team of the round before works on this one too, until a coordinator changes it.
  insert into public.post_round_assignments (round_id, staff_id, duty, assigned_by)
  select rid, a.staff_id, a.duty, (select auth.uid())
  from public.post_round_assignments a
  where a.round_id = (select r.id from public.post_rounds r
                       where r.batch_id = d.batch_id and r.month = d.month and r.id <> rid and r.status <> 'cancelled'
                       order by r.round_no desc limit 1);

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
  select tute_id, rid, d.month, sum(qty) from pg_temp.post_release where kind = 'item' and linked group by tute_id;

  -- This month's standard set left out for a released learner (Send only, removed titles) stays out of later rounds.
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
                     where pi.active and pi.student_key = any (r.recipient_key || r.also) and pi.tute_id = s.tute_id and pi.month = d.month)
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
-- 3. The month's list and removing a round
-- -----------------------------------------------------------------------------
-- Tute stock and class totals read this list, so it holds the students of every round of the month, each once.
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
  with every as (
    select r.*, pd.created_at as drafted
    from public.post_draft_rows r
    join public.post_drafts pd on pd.id = r.draft_id and pd.month = m
    left join public.post_rounds ro on ro.id = pd.round_id
    where r.card_id = p_card and r.source_key not like 'one:%'
      and (pd.state = 'open' or (pd.state = 'released' and ro.status is distinct from 'cancelled'))
  ), newest as (
    -- The newest round decides, also when it took the student off this class.
    select distinct on (e.recipient_key) e.* from every e
    order by e.recipient_key, e.drafted desc, e.removed_at is not null, e.source_row, e.id
  )
  insert into public.post_list_students (card_id, class_id, month, student_key, full_name, whatsapp)
  select l.card_id, l.class_id, m, r.recipient_key, r.display_name,
    case when r.phone1 is not null then '94' || substr(r.phone1, 2) end
  from newest r
  join public.post_month_lists l on l.card_id = p_card and l.month = m
  where r.removed_at is null
    -- Listed under their newer key.
    and r.recipient_key not in (select k from newest o cross join lateral unnest(o.also) k where o.removed_at is null and k <> o.recipient_key);
  get diagnostics n = row_count;
  return n;
end;
$$;

create or replace function public.post_top_up_remove(p_draft uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Checks access and that the draft is open, and holds it so no list lands meanwhile.
  d public.post_drafts := public.post_draft_lock(p_draft);
  c uuid;
begin
  if d.kind <> 'top_up' then
    raise exception 'The first round of a month can''t be removed.' using errcode = 'P0001';
  end if;
  update public.post_drafts set state = 'discarded', updated_at = now() where id = d.id;
  for c in select distinct card_id from public.post_draft_rows where draft_id = d.id loop
    perform public.post_draft_list_sync(d.id, c);
    -- A class that was only in this round has no list again.
    delete from public.post_month_lists l where l.card_id = c and l.month = d.month
       and not exists (select 1 from public.post_list_students s where s.card_id = c and s.month = d.month);
  end loop;
  perform public.write_activity('post.top_up_removed', 'post_draft', d.id::text, null,
    'Removed a ' || public.month_name(d.month) || ' Speed Post round before packing', '{}'::jsonb);
end;
$$;

-- Undo for the above, while no other round is being prepared.
create or replace function public.post_top_up_restore(p_draft uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.post_drafts;
  c uuid;
begin
  if not public.has_page('post', true) then
    raise exception 'You are not allowed to prepare Speed Post.' using errcode = '42501';
  end if;
  select * into d from public.post_drafts where id = p_draft for update;
  if d.id is null or d.state <> 'discarded' then
    raise exception 'This round is not removed. Refresh the page.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.post_drafts where batch_id = d.batch_id and month = d.month and state = 'open') then
    raise exception 'Another round is being prepared now.' using errcode = 'P0001';
  end if;
  update public.post_drafts set state = 'open', updated_at = now() where id = d.id;
  for c in select distinct card_id from public.post_draft_rows where draft_id = d.id and source_key not like 'one:%' loop
    insert into public.post_month_lists (card_id, class_id, month, file_name, uploaded_by, uploaded_at)
    select pc.id, pc.class_id, d.month,
           coalesce((select u.file_name from public.post_uploads u where u.draft_id = d.id and u.card_id = c and u.applied_revision is not null
                      order by u.created_at desc limit 1), ''), (select auth.uid()), now()
    from public.post_cards pc where pc.id = c
    on conflict (card_id, month) do nothing;
    perform public.post_draft_list_sync(d.id, c);
  end loop;
  perform public.write_activity('post.top_up_restored', 'post_draft', d.id::text, null,
    'Brought back a ' || public.month_name(d.month) || ' Speed Post round', '{}'::jsonb);
end;
$$;

revoke all on function public.post_round_number() from public, anon, authenticated;
revoke all on function public.post_person_key(jsonb) from public, anon, authenticated;
revoke all on function public.post_prior_row(uuid, uuid, uuid, text, jsonb, boolean) from public, anon, authenticated;
revoke all on function public.post_draft_resolve(uuid) from public, anon, authenticated;
revoke all on function public.post_draft_list_sync(uuid, uuid) from public, anon, authenticated;
revoke all on function public.post_month_rounds(uuid, date) from public, anon;
revoke all on function public.post_draft_sent_before(uuid, text, boolean) from public, anon;
revoke all on function public.post_draft_earlier(uuid) from public, anon;
revoke all on function public.post_top_up_remove(uuid) from public, anon;
revoke all on function public.post_top_up_restore(uuid) from public, anon;
grant execute on function public.post_month_rounds(uuid, date) to authenticated;
grant execute on function public.post_draft_sent_before(uuid, text, boolean) to authenticated;
grant execute on function public.post_draft_earlier(uuid) to authenticated;
grant execute on function public.post_top_up_remove(uuid) to authenticated;
grant execute on function public.post_top_up_restore(uuid) to authenticated;
