-- Tute slips: who got their tutes, class by class.
--
--   1. class_month_tutes.give_later: a planned tute that is not being handed out yet.
--   2. tute_slips / tute_slip_items: one numbered slip per class and day, with a line per student and tute.
--      A line is given, or owed when the shelf ran out.
--   3. tute_give, tute_give_heads, tute_give_owed, tute_take_back: the only ways to write them. Every copy that
--      leaves or comes back is also a stock move. Copies that come back are a plus "class_issue", so everything
--      that adds up "given this month" stays right without a change.
--   4. tute_give_board, tute_give_students, tute_give_find, tute_slips_list: what the page reads. No phone
--      numbers or emails leave the database, only the last four digits to tell two same names apart.
--   5. Speed Post works for every batch.
--
-- Stock alerts are not sent from here: they take a quarter of a second, and the page sends them after it loads.
-- Safe to run again. Run in the Supabase SQL Editor as one script.

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------
alter table public.class_month_tutes add column if not exists give_later boolean not null default false;

create table if not exists public.tute_slips (
  id         uuid primary key default gen_random_uuid(),
  no         bigint generated always as identity unique,
  class_id   uuid not null references public.fee_classes (id) on delete cascade,
  month      date not null check (extract(day from month) = 1),
  day        date not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (class_id, month, day)
);

create table if not exists public.tute_slip_items (
  id            bigint generated always as identity primary key,
  slip_id       uuid not null references public.tute_slips (id) on delete cascade,
  class_id      uuid not null references public.fee_classes (id) on delete cascade,
  month         date not null,
  tute_id       uuid not null references public.class_tutes (id) on delete restrict,
  -- Null when a room was counted instead of ticking names.
  student_key   text,
  student_name  text not null default '',
  copies        integer not null default 1 check (copies between 1 and 100000),
  owed          boolean not null default false,
  request_id    uuid not null,
  given_by      uuid references public.profiles (id) on delete set null,
  given_at      timestamptz not null default now(),
  taken_back_at timestamptz,
  taken_back_by uuid references public.profiles (id) on delete set null,
  check (student_key is null or copies = 1),
  check (student_key is not null or not owed)
);
-- A student has a tute once a month, whoever taps first.
create unique index if not exists tute_slip_items_once
  on public.tute_slip_items (class_id, month, tute_id, student_key) where taken_back_at is null and student_key is not null;
create index if not exists tute_slip_items_live on public.tute_slip_items (class_id, month) where taken_back_at is null;
create index if not exists tute_slip_items_slip on public.tute_slip_items (slip_id);
create index if not exists tute_slip_items_tute on public.tute_slip_items (tute_id);
create index if not exists tute_slip_items_request on public.tute_slip_items (request_id);

alter table public.tute_slips enable row level security;
alter table public.tute_slip_items enable row level security;
revoke all on public.tute_slips, public.tute_slip_items from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Helpers
-- -----------------------------------------------------------------------------

-- Locks the tutes in one order, so two people giving at the same moment wait for each other. An uncounted shelf
-- would mark everybody as owed, so it has to be counted first.
create or replace function public.tute_slip_lock(p_tutes uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t record;
begin
  for t in select id, name, counted_at from public.class_tutes where id = any (p_tutes) order by id for update loop
    if t.counted_at is null and not exists (select 1 from public.tute_stock_moves mv where mv.tute_id = t.id) then
      raise exception 'Count "%" on the shelf first.', t.name using errcode = 'P0001';
    end if;
  end loop;
end;
$$;

-- Today's slip of a class, made on the first tute given.
create or replace function public.tute_slip_today(p_class uuid, p_month date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Colombo')::date;
  slip record;
  class_name text;
begin
  select id into slip from public.tute_slips where class_id = p_class and month = p_month and day = today;
  if slip.id is not null then
    return slip.id;
  end if;
  insert into public.tute_slips (class_id, month, day, created_by)
  values (p_class, p_month, today, (select auth.uid()))
  on conflict (class_id, month, day) do nothing
  returning id, no into slip;
  if slip.id is null then
    return (select id from public.tute_slips where class_id = p_class and month = p_month and day = today);
  end if;
  select name into class_name from public.fee_classes where id = p_class;
  perform public.write_activity('tute.slip', 'fee_class', p_class::text, null,
    'Started tute slip ' || slip.no || ' for ' || class_name || ' (' || public.month_name(p_month) || ')',
    jsonb_build_object('class_id', p_class, 'month', p_month, 'slip', slip.no));
  return slip.id;
end;
$$;

-- Students of a class list who come to the hall. The others get theirs by Speed Post.
create or replace function public.tute_hall_students(p_class uuid, p_month date)
returns table (id uuid, student_key text, full_name text, phone_end text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.student_key, s.full_name, right(coalesce(s.whatsapp_norm, s.mobile_norm, ''), 4)
  from public.fee_month_students s
  where s.class_id = p_class and s.month = p_month and s.institute not ilike '%online%';
$$;

revoke all on function public.tute_slip_lock(uuid[]) from public, anon, authenticated;
revoke all on function public.tute_slip_today(uuid, date) from public, anon, authenticated;
revoke all on function public.tute_hall_students(uuid, date) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Give and take back
-- -----------------------------------------------------------------------------

-- Gives these students every tute of the folder they do not have yet. Asking twice gives once.
create or replace function public.tute_give(p_class uuid, p_month date, p_students uuid[], p_request uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  m date := date_trunc('month', p_month)::date;
  tutes uuid[];
  t uuid;
  slip uuid;
  free integer;
  n integer;
  short integer;
  given integer := 0;
  owed integer := 0;
begin
  if not public.has_page('tutes', true) then
    raise exception 'You are not allowed to give out tutes.' using errcode = '42501';
  end if;
  if p_request is null or coalesce(cardinality(p_students), 0) not between 1 and 5000 then
    raise exception 'Choose the students first.' using errcode = 'P0001';
  end if;
  select array_agg(tute_id order by tute_id) into tutes
    from public.class_month_tutes where class_id = p_class and month = m and not give_later;
  if tutes is null then
    raise exception 'Put a tute in this class first.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.tute_hall_students(p_class, m) s where s.id = any (p_students)) then
    raise exception 'The student list has changed. Open the class again.' using errcode = 'P0001';
  end if;
  perform public.tute_slip_lock(tutes);
  slip := public.tute_slip_today(p_class, m);

  foreach t in array tutes loop
    free := greatest(public.tute_available(t), 0);
    with waiting as (
      select s.student_key, s.full_name, row_number() over (order by array_position(p_students, s.id)) as place
      from public.tute_hall_students(p_class, m) s
      where s.id = any (p_students)
        and not exists (select 1 from public.tute_slip_items i
                        where i.class_id = p_class and i.month = m and i.tute_id = t
                          and i.student_key = s.student_key and i.taken_back_at is null)
    ), added as (
      insert into public.tute_slip_items (slip_id, class_id, month, tute_id, student_key, student_name, owed, request_id, given_by)
      select slip, p_class, m, t, w.student_key, w.full_name, w.place > free, p_request, me from waiting w
      returning tute_slip_items.owed
    )
    select count(*) filter (where not a.owed), count(*) filter (where a.owed) into n, short from added a;
    if n > 0 then
      insert into public.tute_stock_moves (tute_id, qty, kind, class_id, month, ref_id, created_by)
      values (t, -n, 'class_issue', p_class, m, slip, me);
    end if;
    given := given + n;
    owed := owed + short;
  end loop;
  return jsonb_build_object('given', given, 'owed', owed);
end;
$$;

-- A class without a list: so many students are in the room, and each gets these tutes.
create or replace function public.tute_give_heads(p_class uuid, p_month date, p_tutes uuid[], p_heads integer, p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  m date := date_trunc('month', p_month)::date;
  t record;
  slip uuid;
  free integer;
begin
  if not public.has_page('tutes', true) then
    raise exception 'You are not allowed to give out tutes.' using errcode = '42501';
  end if;
  if p_request is null or p_heads is null or p_heads not between 1 and 5000 then
    raise exception 'Students must be between 1 and 5,000.' using errcode = 'P0001';
  end if;
  if coalesce(cardinality(p_tutes), 0) = 0 or exists (
    select 1 from unnest(p_tutes) x
    where not exists (select 1 from public.class_month_tutes l where l.class_id = p_class and l.month = m and l.tute_id = x)
  ) then
    raise exception 'Choose a tute of this class.' using errcode = 'P0001';
  end if;
  perform public.tute_slip_lock(p_tutes);
  -- The same tap sent twice.
  if exists (select 1 from public.tute_slip_items where request_id = p_request) then
    return;
  end if;
  slip := public.tute_slip_today(p_class, m);
  for t in select id, name from public.class_tutes where id = any (p_tutes) order by id loop
    free := greatest(public.tute_available(t.id), 0);
    if free < p_heads then
      raise exception 'Only % copies of "%" are free.', free, t.name using errcode = 'P0001';
    end if;
    insert into public.tute_slip_items (slip_id, class_id, month, tute_id, copies, request_id, given_by)
    values (slip, p_class, m, t.id, p_heads, p_request, me);
    insert into public.tute_stock_moves (tute_id, qty, kind, class_id, month, ref_id, created_by)
    values (t.id, -p_heads, 'class_issue', p_class, m, slip, me);
  end loop;
end;
$$;

-- Copies came: give them to the students of this class who are still waiting for one, first come first served.
create or replace function public.tute_give_owed(p_class uuid, p_month date, p_tute uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  m date := date_trunc('month', p_month)::date;
  free integer;
  slip uuid;
  n integer;
begin
  if not public.has_page('tutes', true) then
    raise exception 'You are not allowed to give out tutes.' using errcode = '42501';
  end if;
  perform public.tute_slip_lock(array[p_tute]);
  free := greatest(public.tute_available(p_tute), 0);
  if free = 0 then
    raise exception 'There are no free copies yet.' using errcode = 'P0001';
  end if;
  slip := public.tute_slip_today(p_class, m);
  with next as (
    select i.id from public.tute_slip_items i
    where i.class_id = p_class and i.month = m and i.tute_id = p_tute and i.owed and i.taken_back_at is null
    order by i.given_at, i.id
    limit free
  )
  update public.tute_slip_items i
     set owed = false, slip_id = slip, given_by = me
    from next where i.id = next.id;
  get diagnostics n = row_count;
  if n > 0 then
    insert into public.tute_stock_moves (tute_id, qty, kind, class_id, month, ref_id, created_by)
    values (p_tute, -n, 'class_issue', p_class, m, slip, me);
  end if;
  return n;
end;
$$;

-- Undo. By request: everything that one tap gave. By student: what they got last.
create or replace function public.tute_take_back(p_class uuid, p_month date, p_students uuid[] default null, p_request uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  m date := date_trunc('month', p_month)::date;
  n integer;
begin
  if not public.has_page('tutes', true) then
    raise exception 'You are not allowed to take back tutes.' using errcode = '42501';
  end if;
  if (p_request is null) = (p_students is null) then
    raise exception 'Choose what to take back.' using errcode = 'P0001';
  end if;
  -- The same lock as giving, so a give and a take back of one student cannot cross.
  perform 1 from public.class_tutes ct
   where ct.id in (select i.tute_id from public.tute_slip_items i where i.class_id = p_class and i.month = m and i.taken_back_at is null)
   order by ct.id for update;

  with live as (
    select i.id, i.request_id, i.student_key, i.given_at,
           max(i.given_at) over (partition by i.student_key) as last_at
    from public.tute_slip_items i
    where i.class_id = p_class and i.month = m and i.taken_back_at is null
  ), picked as (
    select l.id from live l
    where l.request_id = p_request
       or (l.given_at = l.last_at and l.student_key in (
             select s.student_key from public.tute_hall_students(p_class, m) s where s.id = any (p_students)))
  ), back as (
    update public.tute_slip_items i set taken_back_at = now(), taken_back_by = me
      from picked where i.id = picked.id
    returning i.tute_id, i.slip_id, i.copies, i.owed
  ), moved as (
    insert into public.tute_stock_moves (tute_id, qty, kind, class_id, month, ref_id, created_by)
    select b.tute_id, sum(b.copies), 'class_issue', p_class, m, b.slip_id, me
    from back b where not b.owed group by b.tute_id, b.slip_id
    returning 1
  )
  select count(*) into n from back;
  return n;
end;
$$;

-- Keep a planned tute in the folder without giving it yet, or start giving it.
create or replace function public.tute_give_later(p_class uuid, p_month date, p_tute uuid, p_later boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_page('tutes', true) then
    raise exception 'You are not allowed to give out tutes.' using errcode = '42501';
  end if;
  update public.class_month_tutes set give_later = coalesce(p_later, false)
   where class_id = p_class and month = date_trunc('month', p_month)::date and tute_id = p_tute;
  if not found then
    raise exception 'This tute is not in the class any more.' using errcode = 'P0001';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. What the page reads
-- -----------------------------------------------------------------------------

-- Every class in use with its tutes for the month and how many students still wait.
create or replace function public.tute_give_board(p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  m date := date_trunc('month', p_month)::date;
begin
  if not public.has_page('tutes') then
    raise exception 'You are not allowed to see tute stock.' using errcode = '42501';
  end if;
  return (
    with hall as (
      select fc.id as class_id, s.student_key
      from public.fee_classes fc cross join lateral public.tute_hall_students(fc.id, m) s
      where fc.is_active
    ), live as (
      select i.class_id, i.tute_id, i.student_key, i.copies, i.owed
      from public.tute_slip_items i where i.month = m and i.taken_back_at is null
    ), links as (
      select l.id, l.class_id, l.tute_id, l.sort_order, l.created_at, l.give_later,
             coalesce(sum(v.copies) filter (where not v.owed), 0) as given,
             coalesce(sum(v.copies) filter (where v.student_key is null), 0) as heads,
             count(*) filter (where v.owed) as owed
      from public.class_month_tutes l
      left join live v on v.class_id = l.class_id and v.tute_id = l.tute_id
      where l.month = m
      group by l.id
    ), now_giving as (
      select l.class_id, count(*) as n from links l where not l.give_later group by l.class_id
    ), waiting as (
      select x.class_id, count(*) as n
      from (
        select h.class_id, h.student_key, count(v.tute_id) as has
        from hall h
        left join (select v.class_id, v.student_key, v.tute_id
                   from live v join links l on l.class_id = v.class_id and l.tute_id = v.tute_id and not l.give_later) v
          on v.class_id = h.class_id and v.student_key = h.student_key
        group by h.class_id, h.student_key
      ) x
      join now_giving g on g.class_id = x.class_id and x.has < g.n
      group by x.class_id
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', fc.id, 'name', fc.name, 'batch', b.name,
             'listed', exists (select 1 from public.fee_month_imports i where i.class_id = fc.id and i.month = m),
             'students', (select count(*) from hall h where h.class_id = fc.id),
             'waiting', greatest(coalesce(w.n, 0)
                                 - coalesce((select min(l.heads) from links l where l.class_id = fc.id and not l.give_later), 0), 0),
             'posted', (select count(*) from public.fee_month_students s
                         where s.class_id = fc.id and s.month = m and s.institute ilike '%online%'),
             'tutes', coalesce((select jsonb_agg(jsonb_build_object(
                                  'link', l.id, 'id', l.tute_id, 'later', l.give_later,
                                  'given', l.given, 'heads', l.heads, 'owed', l.owed) order by l.sort_order, l.created_at)
                                from links l where l.class_id = fc.id), '[]'::jsonb))
           order by b.sort_order, b.name, fc.name), '[]'::jsonb)
    from public.fee_classes fc
    join public.batches b on b.id = fc.batch_id
    left join waiting w on w.class_id = fc.id
    where fc.is_active);
end;
$$;

-- The names in one folder, with the tutes each one has.
create or replace function public.tute_give_students(p_class uuid, p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  m date := date_trunc('month', p_month)::date;
begin
  if not public.has_page('tutes') then
    raise exception 'You are not allowed to see tute stock.' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', s.id, 'name', s.full_name, 'end', s.phone_end,
             'have', coalesce(v.have, '{}'), 'owed', coalesce(v.owed, '{}')) order by lower(s.full_name), s.id), '[]'::jsonb)
    from public.tute_hall_students(p_class, m) s
    left join lateral (
      select array_agg(i.tute_id) filter (where not i.owed) as have, array_agg(i.tute_id) filter (where i.owed) as owed
      from public.tute_slip_items i
      where i.class_id = p_class and i.month = m and i.student_key = s.student_key and i.taken_back_at is null
    ) v on true);
end;
$$;

-- "Which class is this student in?" for the search box.
create or replace function public.tute_give_find(p_month date, p_text text)
returns table (id uuid, name text, class_id uuid, class_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  m date := date_trunc('month', p_month)::date;
  part text := lower(trim(coalesce(p_text, '')));
begin
  if not public.has_page('tutes') then
    raise exception 'You are not allowed to see tute stock.' using errcode = '42501';
  end if;
  if char_length(part) < 2 then
    return;
  end if;
  return query
    select s.id, s.full_name, fc.id, fc.name
    from public.fee_month_students s
    join public.fee_classes fc on fc.id = s.class_id and fc.is_active
    where s.month = m and s.institute not ilike '%online%'
      and (strpos(lower(s.full_name), part) > 0
           or (part ~ '^[0-9]{4,}$' and right(coalesce(s.whatsapp_norm, s.mobile_norm, ''), 9) like '%' || right(part, 9)))
    order by strpos(lower(s.full_name), part), lower(s.full_name), fc.name
    limit 6;
end;
$$;

-- The last slips, newest first.
create or replace function public.tute_slips_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_page('tutes') then
    raise exception 'You are not allowed to see tute stock.' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(x.slip order by x.day desc, x.no desc), '[]'::jsonb)
    from (
      select sl.day, sl.no, jsonb_build_object(
               'no', sl.no, 'day', sl.day, 'month', to_char(sl.month, 'YYYY-MM'), 'class_id', sl.class_id,
               'class', fc.name, 'by', coalesce(pr.full_name, ''),
               'students', (select count(distinct i.student_key) + coalesce(max(h.n), 0)
                            from public.tute_slip_items i
                            left join lateral (select sum(q.most) as n from (
                              select max(r.copies) as most from public.tute_slip_items r
                              where r.slip_id = sl.id and r.student_key is null and r.taken_back_at is null group by r.request_id) q) h on true
                            where i.slip_id = sl.id and i.taken_back_at is null),
               'tutes', (select jsonb_agg(jsonb_build_object('id', y.tute_id, 'name', ct.name, 'given', y.given, 'owed', y.owed) order by ct.name)
                         from (select i.tute_id, coalesce(sum(i.copies) filter (where not i.owed), 0) as given, count(*) filter (where i.owed) as owed
                               from public.tute_slip_items i where i.slip_id = sl.id and i.taken_back_at is null group by i.tute_id) y
                         join public.class_tutes ct on ct.id = y.tute_id)) as slip
      from public.tute_slips sl
      join public.fee_classes fc on fc.id = sl.class_id
      left join public.profiles pr on pr.id = sl.created_by
      where exists (select 1 from public.tute_slip_items i where i.slip_id = sl.id and i.taken_back_at is null)
      order by sl.day desc, sl.no desc
      limit 100
    ) x);
end;
$$;

revoke all on function public.tute_give(uuid, date, uuid[], uuid) from public, anon;
revoke all on function public.tute_give_heads(uuid, date, uuid[], integer, uuid) from public, anon;
revoke all on function public.tute_give_owed(uuid, date, uuid) from public, anon;
revoke all on function public.tute_take_back(uuid, date, uuid[], uuid) from public, anon;
revoke all on function public.tute_give_later(uuid, date, uuid, boolean) from public, anon;
revoke all on function public.tute_give_board(date) from public, anon;
revoke all on function public.tute_give_students(uuid, date) from public, anon;
revoke all on function public.tute_give_find(date, text) from public, anon;
revoke all on function public.tute_slips_list() from public, anon;
grant execute on function public.tute_give(uuid, date, uuid[], uuid) to authenticated;
grant execute on function public.tute_give_heads(uuid, date, uuid[], integer, uuid) to authenticated;
grant execute on function public.tute_give_owed(uuid, date, uuid) to authenticated;
grant execute on function public.tute_take_back(uuid, date, uuid[], uuid) to authenticated;
grant execute on function public.tute_give_later(uuid, date, uuid, boolean) to authenticated;
grant execute on function public.tute_give_board(date) to authenticated;
grant execute on function public.tute_give_students(uuid, date) to authenticated;
grant execute on function public.tute_give_find(date, text) to authenticated;
grant execute on function public.tute_slips_list() to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Speed Post for every batch, not only the first one tried
-- -----------------------------------------------------------------------------
alter table public.batches alter column post_pilot set default true;
update public.batches set post_pilot = true where not post_pilot;

notify pgrst, 'reload schema';
