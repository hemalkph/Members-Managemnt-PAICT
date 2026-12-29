-- =============================================================================
-- Speed Post special students: a list of students who get more, or only some, of the tutes.
-- Safe to run more than once. Run after 20270224000134.
--
--   special                 Null for an ordinary student. For a special one, the words of the special list
--                           ("2027 GR DEC (NOV TUTES INCLUDE)"), or empty when somebody picked them by hand.
--   special_ok              A person has checked what the words mean. Packing can't start before that.
--   sp:<key>                The key of a special student who is not on their class's own list. Class lists
--                           leave these rows alone, and they are not counted as students of the class.
--   post_draft_special_save Adds, changes or takes off special students, many at a time. Undo is the same call.
--   post_draft_apply        A class list that comes later finds its special students and keeps their parcels.
--   post_draft_resolve      Raises 'special' while the words wait for a person.
--   post_draft_plan         Special parcels with the same tutes get letters next to each other.
--   post_draft_overview     Each class with its tutes of the months around this one.
--   post_packing_summary    The class tutes that must not go in a special parcel.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Who is special
-- -----------------------------------------------------------------------------
alter table public.post_draft_rows add column if not exists special text check (special is null or char_length(special) <= 300);
alter table public.post_draft_rows add column if not exists special_ok boolean not null default false;

-- The same student on two lists: the same Student ID, or the same name and first mobile.
create or replace function public.post_same_student(a jsonb, b jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case when coalesce(a ->> 'stable_key', '') <> '' and coalesce(b ->> 'stable_key', '') <> ''
              then lower(a ->> 'stable_key') = lower(b ->> 'stable_key')
              else coalesce(public.post_person_key(a) = public.post_person_key(b), false) end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Saving special students
-- -----------------------------------------------------------------------------
-- One entry for each student:
--   row_id         a student who is on this sheet already, or without it
--   card_id, name, address, city, mobile1, mobile2, description, stable_key, display_name, phone1, phone2,
--   source_row, new_student, issues      a line of the special list, as post_draft_stage takes them
--   special, ok    the list's words, and whether a person checked them. Null makes the student ordinary again,
--                  and takes a student who is on no class list off the sheet. Saving them again brings them back.
--   content_month  the posting month unless given
--   sets, choices  as in post_draft_choice_save
-- Returns the row of each entry, in the same order.
create or replace function public.post_draft_special_save(p_draft uuid, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.post_drafts;
  c public.post_cards;
  r public.post_draft_rows;
  was public.post_draft_rows;
  x jsonb;
  src jsonb;
  k text;
  words text;
  home boolean;
  ids uuid[] := '{}';
  rev integer;
begin
  d := public.post_draft_lock(p_draft);
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 1000 then
    raise exception 'Choose 1 to 1,000 special students.' using errcode = 'P0001';
  end if;

  for x in select e from jsonb_array_elements(p_rows) with ordinality as l(e, n) order by n loop
    words := left(trim(x ->> 'special'), 300);
    if x ? 'row_id' then
      select * into r from public.post_draft_rows where draft_id = p_draft and id::text = x ->> 'row_id';
      if r.id is null then
        raise exception 'This sheet changed. Refresh the page and choose again.' using errcode = 'P0001';
      end if;
    else
      words := coalesce(words, '');
      select * into c from public.post_cards where batch_id = d.batch_id and archived_at is null and id::text = x ->> 'card_id';
      if c.id is null then
        raise exception 'Choose a class of this batch for each special student.' using errcode = 'P0001';
      end if;
      src := jsonb_build_object(
        'name', left(trim(coalesce(x ->> 'name', '')), 150),
        'address', left(trim(coalesce(x ->> 'address', '')), 500),
        'city', left(trim(coalesce(x ->> 'city', '')), 100),
        'mobile1', left(trim(coalesce(x ->> 'mobile1', '')), 40),
        'mobile2', left(trim(coalesce(x ->> 'mobile2', '')), 40),
        'description', left(trim(coalesce(x ->> 'description', '')), 100),
        'stable_key', left(trim(coalesce(x ->> 'stable_key', '')), 100));
      if src ->> 'name' = '' then
        raise exception 'A special student has no name.' using errcode = 'P0001';
      end if;
      k := left(case when src ->> 'stable_key' <> '' then 'id:' || lower(src ->> 'stable_key')
                     else 'np:' || lower(regexp_replace(src ->> 'name', '\s+', ' ', 'g')) || '|' || regexp_replace(src ->> 'mobile1', '\D', '', 'g') end, 290);

      -- On this sheet already, on the list of the same class? Then it is that row, so there is one parcel.
      select o.* into r
        from public.post_draft_rows o join public.post_cards oc on oc.id = o.card_id
       where o.draft_id = p_draft and o.source_key not like 'one:%'
         and (oc.id = c.id or oc.class_id = c.class_id)
         and (o.source_key in (k, 'sp:' || k) or public.post_same_student(o.source, src))
         -- Taken off before, and here again.
         and (o.removed_at is null or (oc.id = c.id and o.source_key = 'sp:' || k))
       order by o.removed_at is null desc, oc.id = c.id desc, o.source_row, o.id limit 1;

      if r.id is null then
        -- A student of an earlier round keeps their key and what a person fixed on their label.
        select * into was from public.post_prior_row(d.batch_id, p_draft, c.id, k, src);
        home := coalesce(was.source ->> 'address' = src ->> 'address' and was.source ->> 'city' = src ->> 'city', false);
        insert into public.post_draft_rows (
          draft_id, card_id, source_key, source_row, source, recipient_key, also, kept_apart,
          display_name, address, city, address_ok, confirmed_by, confirmed_at, phone1, phone2, new_student, issues)
        values (
          p_draft, c.id, 'sp:' || k, coalesce((x ->> 'source_row')::int, 0), src,
          coalesce(was.recipient_key, case when src ->> 'stable_key' <> '' then 'id:' || lower(src ->> 'stable_key') else 'row:' || gen_random_uuid() end),
          coalesce(was.also, '{}'), coalesce(was.kept_apart, '{}'),
          case when was.source ->> 'name' = src ->> 'name' then was.display_name
               else left(coalesce(nullif(trim(x ->> 'display_name'), ''), src ->> 'name'), 150) end,
          case when home then was.address else src ->> 'address' end,
          case when home then was.city else src ->> 'city' end,
          home and was.address_ok,
          case when home and was.address_ok then was.confirmed_by end,
          case when home and was.address_ok then was.confirmed_at end,
          case when coalesce(x ->> 'phone1', '') ~ '^0[0-9]{9}$' then x ->> 'phone1' end,
          case when coalesce(x ->> 'phone2', '') ~ '^0[0-9]{9}$' then x ->> 'phone2' end,
          coalesce((x ->> 'new_student')::boolean, false),
          array(select jsonb_array_elements_text(coalesce(x -> 'issues', '[]'::jsonb))))
        returning * into r;
      elsif r.special = words and r.special_ok and r.removed_at is null then
        -- The same list again: what a person answered stays.
        ids := ids || r.id;
        continue;
      end if;
    end if;

    if words is null and r.source_key like 'sp:%' then
      update public.post_draft_rows set
        removed_at = now(), removed_by = (select auth.uid()), hold_reason = coalesce(hold_reason, 'Removed from this class'),
        household = null, match_checked = false, updated_at = now()
      where draft_id = p_draft and id = r.id and removed_at is null;
      -- A shared parcel with one learner left is an ordinary parcel again.
      update public.post_draft_rows o set household = null, updated_at = now()
       where o.draft_id = p_draft and o.household = r.household
         and (select count(distinct h.recipient_key) from public.post_draft_rows h where h.draft_id = p_draft and h.household = r.household) < 2;
    else
      update public.post_draft_rows set
        special = words,
        special_ok = words is not null and coalesce((x ->> 'ok')::boolean, false),
        content_month = case when x ? 'content_month' then (x ->> 'content_month' || '-01')::date else d.month end,
        sets = coalesce((x ->> 'sets')::int, 1),
        removed_at = null, removed_by = null, hold_reason = nullif(hold_reason, 'Removed from this class'),
        updated_at = now()
      where draft_id = p_draft and id = r.id;
      perform public.post_draft_choice_save(r.id, x -> 'choices');
    end if;
    ids := ids || r.id;
  end loop;

  rev := public.post_draft_touch(p_draft);
  perform public.write_activity('post.special_saved', 'post_draft', p_draft::text, null,
    'Saved what ' || cardinality(ids) || ' special Speed Post student' || case when cardinality(ids) = 1 then ' gets' else 's get' end,
    jsonb_build_object('row_ids', to_jsonb(ids)));
  return jsonb_build_object('ids', to_jsonb(ids), 'revision', rev);
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. A class list and its special students
-- -----------------------------------------------------------------------------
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
    select x.* from public.post_draft_rows x where p_key like 'id:%' and x.source_key in (p_key, 'sp:' || p_key)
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

  -- A special student who is on this list too is one row: it takes the list's key and keeps its own parcel.
  update public.post_draft_rows r set source_key = m.k, card_id = card.id, updated_at = now()
  from (
    select distinct on (o.k) o.id, o.k
    from (select distinct on (s.id) s.id, x.k, x.source_row
          from public.post_draft_rows s
          join public.post_cards sc on sc.id = s.card_id and (sc.id = card.id or sc.class_id = card.class_id)
          join pg_temp.post_up x on s.source_key = 'sp:' || x.k or public.post_same_student(s.source, x.source)
          where s.draft_id = p_draft and s.source_key like 'sp:%' and s.removed_at is null
            and not exists (select 1 from public.post_draft_rows t where t.draft_id = p_draft and t.card_id = card.id and t.source_key = x.k)
          order by s.id, x.source_row) o
    order by o.k, o.source_row, o.id) m
  where r.draft_id = p_draft and r.id = m.id;

  delete from public.post_draft_rows r
   where r.draft_id = p_draft and r.card_id = card.id and r.source_key not like 'one:%' and r.removed_at is null and r.special is null
     and not exists (select 1 from pg_temp.post_up x where x.k = r.source_key);
  get diagnostics n_removed = row_count;
  -- A special student whose name is not on this list stays, as a special student only.
  update public.post_draft_rows r set source_key = 'sp:' || r.source_key, updated_at = now()
   where r.draft_id = p_draft and r.card_id = card.id and r.special is not null and r.removed_at is null
     and r.source_key not like 'one:%' and r.source_key not like 'sp:%'
     and not exists (select 1 from pg_temp.post_up x where x.k = r.source_key);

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
    -- What a special student gets was chosen for them, so the list no longer says it.
    content_month = case when r.special is null and r.source ->> 'description' is distinct from x.source ->> 'description'
                         then (x.suggest ->> 'content_month' || '-01')::date else r.content_month end,
    sets = case when r.special is null and r.source ->> 'description' is distinct from x.source ->> 'description'
                then (x.suggest ->> 'sets')::int else r.sets end,
    new_student = case when r.special is null and r.source ->> 'description' is distinct from x.source ->> 'description'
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
           z.class_month, z.class_month and was.special is null and was.source ->> 'description' = x.source ->> 'description' as paid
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
      select * from public.post_draft_rows where draft_id = p_draft and card_id = u.card_id and source_key not like 'one:%' and source_key not like 'sp:%'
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
      from cur c where c.removed_at is null and c.special is null and not exists (select 1 from up where up.k = c.source_key)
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
  -- One-off parcels and special students from their own list are not on the class's list.
  with every as (
    select r.*, pd.created_at as drafted
    from public.post_draft_rows r
    join public.post_drafts pd on pd.id = r.draft_id and pd.month = m
    left join public.post_rounds ro on ro.id = pd.round_id
    where r.card_id = p_card and r.source_key not like 'one:%' and r.source_key not like 'sp:%'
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
  for c in select distinct card_id from public.post_draft_rows where draft_id = d.id and source_key not like 'one:%' and source_key not like 'sp:%' loop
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

-- -----------------------------------------------------------------------------
-- 4. What goes in, and in which order it is packed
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
-- Without this it compares every row with every other (migration 115).
set enable_nestloop = off
as $$
  with d as (
    select * from public.post_drafts where id = p_draft
  ), rws as (
    select r.id, r.recipient_key, r.card_id, r.sets, r.new_student, r.extras_decision, r.extras_rev,
           r.hold_reason, r.address_ok, r.issues, r.content_month, r.source_row,
           coalesce(r.content_month, d.month) as cm, c.class_id,
           r.also, r.kept_apart, r.phone1, r.source_key, r.display_name, r.address, r.special, r.special_ok,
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
    -- A person has not said yet what the words of a special list mean.
    select l.id, 'special' from live l where l.special is not null and not l.special_ok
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
           -- Special parcels with the same tutes follow each other, so they are packed together.
           dense_rank() over (order by k.special, case when k.special then k.s_rank else k.g_rank end,
                                       case when k.special then 0 else k.g_titles end,
                                       case when k.special then k.s_first else k.g_first end, k.g_sig, k.g_first, k.gkey) as tray,
           row_number() over (partition by k.gkey order by k.first_row, k.parcel_key) as slot
    from (select keyed.*, min(keyed.rank) over w as g_rank, max(keyed.titles) over w as g_titles,
                 min(keyed.first_row) over w as g_first, min(keyed.sig) over w as g_sig,
                 min(keyed.rank) over s as s_rank, min(keyed.first_row) over s as s_first
          from keyed window w as (partition by keyed.gkey), s as (partition by keyed.special, keyed.sig)) k
  )
  select r.kind, r.row_id, r.recipient_key, r.parcel_key, r.card_id, r.tute_id, r.month, r.qty, r.extra_qty, r.issue,
         p.tray::integer, p.slot::integer, p.gkey, p.special
  from res r
  left join placed p on r.kind = 'item' and p.parcel_key = r.parcel_key;
$$;

-- -----------------------------------------------------------------------------
-- 5. What the pages read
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
        -- The class's tutes of the months around this one, for special students who missed them.
        'months', coalesce((
          select jsonb_agg(jsonb_build_object('month', to_char(z.month, 'YYYY-MM'), 'items', z.items) order by z.month desc)
          from (select cmt.month, jsonb_agg(jsonb_build_object('tute_id', t.id, 'name', t.name, 'code', t.code, 'qty', 1) order by lower(t.name)) as items
                  from public.class_month_tutes cmt join public.class_tutes t on t.id = cmt.tute_id
                 where cmt.class_id = c.class_id and cmt.month <> m and cmt.month between m - interval '11 months' and m + interval '1 month'
                 group by cmt.month) z), '[]'::jsonb),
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
      'special', (p.r).special, 'special_ok', (p.r).special_ok, 'off_list', (p.r).source_key like 'sp:%',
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
    select c.tray, jsonb_agg(jsonb_build_object('tute_id', i.tute_id, 'name', ct.name, 'code', ct.code, 'qty', i.qty, 'month', to_char(i.month, 'YYYY-MM'),
                                                'rack_shelf', ct.rack_shelf, 'rack_slot', ct.rack_slot) order by ct.name) as items
    from counts c
    join public.post_parcel_items i on i.parcel_id = c.first_id and i.active
    join public.class_tutes ct on ct.id = i.tute_id
    group by c.tray
  ), left_out as (
    -- Tutes of the class that are kept out of a special parcel on purpose, so nobody packs them by habit.
    select o.tray, jsonb_agg(jsonb_build_object('tute_id', ct.id, 'name', ct.name, 'code', ct.code) order by ct.name) as items
    from (select c.tray, om.tute_id
            from counts c
            join public.post_parcel_items i on i.parcel_id = c.first_id and i.active
            join public.post_omissions om on om.student_key = i.student_key and om.month = rd.month
           where c.special
          union
          -- Or sent to them in an earlier round.
          select c.tray, e.tute_id
            from counts c
            join public.post_parcel_items i on i.parcel_id = c.first_id and i.active
            join public.post_parcel_items e on e.student_key = i.student_key and e.class_id = i.class_id and e.month = rd.month
                                           and e.active and e.parcel_id <> c.first_id
           where c.special) o
    join public.class_tutes ct on ct.id = o.tute_id
    where not exists (select 1 from counts c join public.post_parcel_items x on x.parcel_id = c.first_id and x.active and x.tute_id = o.tute_id
                       where c.tray = o.tray)
    group by o.tray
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
           'labelled', c.labelled, 'numbers', c.numbers, 'classes', coalesce(nm.classes, '[]'::jsonb),
           'left_out', coalesce(lo.items, '[]'::jsonb)
         ) order by c.tray), '[]'::jsonb)
    into trays
  from counts c
  left join public.post_trays t on t.round_id = p_round and t.tray = c.tray
  left join public.profiles pr on pr.id = t.owner
  left join items it on it.tray = c.tray
  left join undo u on u.tray = c.tray
  left join named nm on nm.tray = c.tray
  left join left_out lo on lo.tray = c.tray;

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
revoke all on function public.post_same_student(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.post_draft_special_save(uuid, jsonb) from public, anon;
grant execute on function public.post_draft_special_save(uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
