-- Resources and finance: expense requests with private receipts, class cost splits and equipment custody.
-- Safe to run twice.
--
--   expense_requests    A purchase asked for in advance or an expense already paid. Main admins
--                       authorise, accept the receipt, decline or record the reimbursement. The
--                       accepted actual cost counts once in Income & profit (money_expenses), by its spend date.
--   cost_splits         How a main admin shares one shared cost between classes, with history.
--   equipment_assets    Tagged items and who holds them. equipment_events keeps every move.

-- 1. Expense requests ---------------------------------------------------------------------

create table if not exists public.expense_requests (
  id              uuid primary key default gen_random_uuid(),
  requested_by    uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  kind            text not null check (kind in ('purchase', 'paid')),
  -- Printing and Speed Post costs are already recorded in Tutes and Speed Post, so they are not here.
  category        text not null check (category in ('stationery', 'equipment', 'transport', 'venue', 'online', 'refreshments', 'repairs', 'other')),
  title           text not null check (char_length(btrim(title)) between 1 and 150),
  note            text not null default '' check (char_length(note) <= 1000),
  -- Asked for (purchase) or claimed (paid). The authorised amount is what a main admin allowed.
  amount          numeric(12, 2) not null check (amount > 0 and amount <= 10000000),
  authorised_amount numeric(12, 2) check (authorised_amount > 0 and authorised_amount <= 10000000),
  -- The accepted actual cost, from the receipt. Only this counts in Income & profit.
  actual_amount   numeric(12, 2) check (actual_amount > 0 and actual_amount <= 10000000),
  spent_on        date,
  class_id        uuid references public.fee_classes (id) on delete set null,
  session_id      uuid references public.class_sessions (id) on delete set null,
  payer           text not null default 'me' check (payer in ('me', 'organisation')),
  external_ref    text not null default '' check (char_length(external_ref) <= 100),
  receipt_path    text check (char_length(receipt_path) between 3 and 400),
  receipt_name    text check (char_length(receipt_name) <= 200),
  state           text not null default 'pending'
                  check (state in ('pending', 'authorised', 'accepted', 'declined', 'reimbursed', 'withdrawn')),
  reimbursed_ref  text check (char_length(reimbursed_ref) between 1 and 100),
  reimbursed_at   timestamptz,
  version         integer not null default 1,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint expense_accepted_has_receipt check (
    state not in ('accepted', 'reimbursed') or (receipt_path is not null and actual_amount is not null and spent_on is not null)
  ),
  constraint expense_reimbursed_has_ref check (state <> 'reimbursed' or (reimbursed_ref is not null and reimbursed_at is not null))
);
create unique index if not exists expense_requests_receipt_unique on public.expense_requests (receipt_path) where receipt_path is not null;
create index if not exists expense_requests_by_idx on public.expense_requests (requested_by, created_at desc);
create index if not exists expense_requests_state_idx on public.expense_requests (state, created_at);
create index if not exists expense_requests_spent_idx on public.expense_requests (spent_on) where state in ('accepted', 'reimbursed');

create table if not exists public.expense_decisions (
  id          bigint generated always as identity primary key,
  request_id  uuid not null references public.expense_requests (id) on delete cascade,
  decision    text not null check (decision in ('submitted', 'edited', 'receipt', 'withdrawn', 'authorise', 'accept_receipt', 'decline', 'reimburse')),
  decided_by  uuid references public.profiles (id) on delete set null,
  note        text not null default '' check (char_length(note) <= 1000),
  amount      numeric(12, 2),
  created_at  timestamptz not null default now()
);
create index if not exists expense_decisions_request_idx on public.expense_decisions (request_id, created_at);

alter table public.expense_requests enable row level security;
alter table public.expense_decisions enable row level security;

drop policy if exists "expense_requests read" on public.expense_requests;
create policy "expense_requests read" on public.expense_requests
  for select to authenticated
  using (requested_by = (select auth.uid()) or public.is_main_admin());

drop policy if exists "expense_decisions read" on public.expense_decisions;
create policy "expense_decisions read" on public.expense_decisions
  for select to authenticated
  using (exists (
    select 1 from public.expense_requests r
    where r.id = request_id and (r.requested_by = (select auth.uid()) or public.is_main_admin())
  ));

-- Every write goes through the functions below.
revoke all on public.expense_requests, public.expense_decisions from anon, authenticated;
grant select on public.expense_requests, public.expense_decisions to authenticated;

-- Receipts: private. A member uploads into their own folder; only they and main admins read.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('expense-receipts', 'expense-receipts', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "expense receipts: add own" on storage.objects;
create policy "expense receipts: add own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'expense-receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "expense receipts: read" on storage.objects;
create policy "expense receipts: read" on storage.objects
  for select to authenticated
  using (bucket_id = 'expense-receipts'
         and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_main_admin()));

-- A member may remove an upload that no request uses yet (a failed submit).
drop policy if exists "expense receipts: remove unused" on storage.objects;
create policy "expense receipts: remove unused" on storage.objects
  for delete to authenticated
  using (bucket_id = 'expense-receipts'
         and (storage.foldername(name))[1] = (select auth.uid())::text
         and not exists (select 1 from public.expense_requests r where r.receipt_path = name));

-- Active classes for the request form: names only, for any signed-in member.
create or replace function public.expense_class_options()
returns table (id uuid, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, b.name || ' · ' || c.name
  from public.fee_classes c
  join public.batches b on b.id = c.batch_id
  where c.is_active and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_active)
  order by b.sort_order, b.name, c.name;
$$;
revoke execute on function public.expense_class_options() from public, anon;
grant execute on function public.expense_class_options() to authenticated;

-- Submit a new request, or change your own while it is still pending (a null receipt keeps the
-- one already sent).
create or replace function public.submit_expense(
  p_id uuid, p_version integer, p_kind text, p_category text, p_title text, p_note text,
  p_amount numeric, p_spent_on date, p_class uuid, p_session uuid, p_payer text, p_ref text,
  p_receipt_path text, p_receipt_name text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  r public.expense_requests;
  new_id uuid;
begin
  if me is null or not exists (select 1 from public.profiles where id = me and is_active) then
    raise exception 'Sign in again.' using errcode = '42501';
  end if;
  if p_category in ('printing', 'postage') then
    raise exception 'Printing and Speed Post costs are recorded in Tutes and Speed Post.' using errcode = 'P0001';
  end if;
  if p_receipt_path is not null and p_receipt_path not like me::text || '/%' then
    raise exception 'Upload the receipt again.' using errcode = '42501';
  end if;
  if p_spent_on is not null and p_spent_on > (now() at time zone 'Asia/Colombo')::date then
    raise exception 'The spend date can''t be in the future.' using errcode = 'P0001';
  end if;

  if p_id is null then
    if p_kind = 'paid' and (p_receipt_path is null or p_spent_on is null) then
      raise exception 'Add the receipt and the date you paid.' using errcode = 'P0001';
    end if;
    insert into public.expense_requests (
      requested_by, kind, category, title, note, amount, spent_on, class_id, session_id, payer, external_ref,
      receipt_path, receipt_name
    ) values (
      me, p_kind, p_category, btrim(p_title), coalesce(p_note, ''), p_amount, p_spent_on, p_class, p_session,
      coalesce(p_payer, 'me'), coalesce(btrim(p_ref), ''), p_receipt_path, p_receipt_name
    ) returning id into new_id;
    insert into public.expense_decisions (request_id, decision, decided_by, amount) values (new_id, 'submitted', me, p_amount);
    return new_id;
  end if;

  select * into r from public.expense_requests where id = p_id for update;
  if not found or r.requested_by <> me then
    raise exception 'Request not found.' using errcode = '42501';
  end if;
  if r.state <> 'pending' or r.version <> p_version then
    raise exception 'This request changed. Refresh and try again.' using errcode = '40001';
  end if;
  -- No new receipt chosen: keep the one already sent.
  if p_kind = 'paid' and (coalesce(p_receipt_path, r.receipt_path) is null or p_spent_on is null) then
    raise exception 'Add the receipt and the date you paid.' using errcode = 'P0001';
  end if;
  update public.expense_requests set
    kind = p_kind, category = p_category, title = btrim(p_title), note = coalesce(p_note, ''), amount = p_amount,
    spent_on = p_spent_on, class_id = p_class, session_id = p_session, payer = coalesce(p_payer, 'me'),
    external_ref = coalesce(btrim(p_ref), ''),
    receipt_path = coalesce(p_receipt_path, receipt_path),
    receipt_name = case when p_receipt_path is null then receipt_name else p_receipt_name end,
    version = version + 1, updated_at = now()
  where id = p_id;
  insert into public.expense_decisions (request_id, decision, decided_by, amount) values (p_id, 'edited', me, p_amount);
  return p_id;
end;
$$;

-- After an authorised purchase: add the receipt, what it really cost and the date.
create or replace function public.add_expense_receipt(
  p_id uuid, p_version integer, p_path text, p_name text, p_actual numeric, p_spent_on date, p_ref text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  r public.expense_requests;
begin
  select * into r from public.expense_requests where id = p_id for update;
  if not found or r.requested_by is distinct from me then
    raise exception 'Request not found.' using errcode = '42501';
  end if;
  if r.state <> 'authorised' or r.version <> p_version then
    raise exception 'This request changed. Refresh and try again.' using errcode = '40001';
  end if;
  if p_path is null or p_path not like me::text || '/%' then
    raise exception 'Upload the receipt again.' using errcode = '42501';
  end if;
  if p_actual is null or p_actual <= 0 or p_spent_on is null or p_spent_on > (now() at time zone 'Asia/Colombo')::date then
    raise exception 'Add what it cost and the date you paid.' using errcode = 'P0001';
  end if;
  update public.expense_requests set
    receipt_path = p_path, receipt_name = p_name, actual_amount = p_actual, spent_on = p_spent_on,
    external_ref = coalesce(nullif(btrim(p_ref), ''), external_ref), version = version + 1, updated_at = now()
  where id = p_id;
  insert into public.expense_decisions (request_id, decision, decided_by, amount) values (p_id, 'receipt', me, p_actual);
end;
$$;

create or replace function public.withdraw_expense(p_id uuid, p_version integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  r public.expense_requests;
begin
  select * into r from public.expense_requests where id = p_id for update;
  if not found or r.requested_by is distinct from me then
    raise exception 'Request not found.' using errcode = '42501';
  end if;
  if r.state not in ('pending', 'authorised') or r.version <> p_version then
    raise exception 'This request changed. Refresh and try again.' using errcode = '40001';
  end if;
  update public.expense_requests set state = 'withdrawn', version = version + 1, updated_at = now() where id = p_id;
  insert into public.expense_decisions (request_id, decision, decided_by) values (p_id, 'withdrawn', me);
end;
$$;

-- A main admin's decision. Never on their own request, so a sole main admin's request waits.
-- Recording a reimbursement starts no transfer and touches no payroll.
create or replace function public.decide_expense(
  p_id uuid, p_version integer, p_decision text, p_note text, p_amount numeric default null, p_ref text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  r public.expense_requests;
  note text := btrim(coalesce(p_note, ''));
begin
  if not public.is_main_admin() then
    raise exception 'Only main admins decide expenses.' using errcode = '42501';
  end if;
  select * into r from public.expense_requests where id = p_id for update;
  if not found then
    raise exception 'Request not found.' using errcode = 'P0001';
  end if;
  if r.requested_by = me then
    raise exception 'Another main admin has to decide your own request.' using errcode = '42501';
  end if;
  if r.version <> p_version then
    raise exception 'This request changed. Refresh and try again.' using errcode = '40001';
  end if;

  if p_decision = 'authorise' then
    if r.kind <> 'purchase' or r.state <> 'pending' then
      raise exception 'Only a pending purchase can be authorised.' using errcode = 'P0001';
    end if;
    update public.expense_requests set state = 'authorised', authorised_amount = coalesce(p_amount, r.amount),
      version = version + 1, updated_at = now() where id = p_id;
  elsif p_decision = 'accept_receipt' then
    if not ((r.kind = 'paid' and r.state = 'pending') or (r.kind = 'purchase' and r.state = 'authorised')) then
      raise exception 'There is no receipt waiting on this request.' using errcode = 'P0001';
    end if;
    if r.receipt_path is null or r.spent_on is null then
      raise exception 'There is no receipt to accept yet.' using errcode = 'P0001';
    end if;
    update public.expense_requests set state = 'accepted',
      actual_amount = coalesce(p_amount, r.actual_amount, r.amount),
      version = version + 1, updated_at = now() where id = p_id;
  elsif p_decision = 'decline' then
    if r.state not in ('pending', 'authorised') then
      raise exception 'This request is already decided.' using errcode = 'P0001';
    end if;
    if char_length(note) < 3 then
      raise exception 'Say why it is declined.' using errcode = 'P0001';
    end if;
    update public.expense_requests set state = 'declined', version = version + 1, updated_at = now() where id = p_id;
  elsif p_decision = 'reimburse' then
    if r.state <> 'accepted' or r.payer <> 'me' then
      raise exception 'Only an accepted expense the member paid can be reimbursed.' using errcode = 'P0001';
    end if;
    if char_length(btrim(coalesce(p_ref, ''))) = 0 then
      raise exception 'Add the transfer or cash reference.' using errcode = 'P0001';
    end if;
    update public.expense_requests set state = 'reimbursed', reimbursed_ref = left(btrim(p_ref), 100),
      reimbursed_at = now(), version = version + 1, updated_at = now() where id = p_id;
  else
    raise exception 'Unknown decision.' using errcode = 'P0001';
  end if;

  insert into public.expense_decisions (request_id, decision, decided_by, note, amount)
  values (p_id, p_decision, me, note, p_amount);
  perform public.notify(
    r.requested_by, 'expense',
    case p_decision
      when 'authorise' then 'Purchase authorised: ' || r.title
      when 'accept_receipt' then 'Expense accepted: ' || r.title
      when 'decline' then 'Expense declined: ' || r.title
      else 'Expense reimbursed: ' || r.title
    end,
    nullif(note, ''), '/work/requests', null
  );
end;
$$;

revoke execute on function public.submit_expense(uuid, integer, text, text, text, text, numeric, date, uuid, uuid, text, text, text, text) from public, anon;
grant execute on function public.submit_expense(uuid, integer, text, text, text, text, numeric, date, uuid, uuid, text, text, text, text) to authenticated;
revoke execute on function public.add_expense_receipt(uuid, integer, text, text, numeric, date, text) from public, anon;
grant execute on function public.add_expense_receipt(uuid, integer, text, text, numeric, date, text) to authenticated;
revoke execute on function public.withdraw_expense(uuid, integer) from public, anon;
grant execute on function public.withdraw_expense(uuid, integer) to authenticated;
revoke execute on function public.decide_expense(uuid, integer, text, text, numeric, text) from public, anon;
grant execute on function public.decide_expense(uuid, integer, text, text, numeric, text) to authenticated;

-- Accepted expenses per calendar month, once each, by the date they were spent. A
-- reimbursement adds nothing: the cost was counted when the receipt was accepted.
create or replace function public.money_expenses(p_from date, p_to date)
returns table (month date, expenses numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  f date := date_trunc('month', p_from)::date;
  t date := date_trunc('month', p_to)::date;
begin
  if not public.is_main_admin() then
    raise exception 'Only main admins can see money.' using errcode = '42501';
  end if;
  if f is null or t is null or t < f or t > (f + interval '23 months')::date then
    raise exception 'Choose at most 24 months.' using errcode = 'P0001';
  end if;
  return query
  select mo.m,
         coalesce((
           select sum(e.actual_amount)
           from public.expense_requests e
           where e.state in ('accepted', 'reimbursed') and date_trunc('month', e.spent_on)::date = mo.m
         ), 0)
  from (select gs::date as m from generate_series(f, t, interval '1 month') gs) mo
  order by mo.m;
end;
$$;
revoke all on function public.money_expenses(date, date) from public, anon, authenticated;
grant execute on function public.money_expenses(date, date) to authenticated;

-- 2. Class cost splits --------------------------------------------------------------------

-- Each shared cost source (a print job, a post round, an expense, or a month's staff pay) can
-- have one live split. Saving again keeps the old one with its end time.
create table if not exists public.cost_splits (
  id           uuid primary key default gen_random_uuid(),
  source       text not null check (source ~ '^(print|post|expense|staff):[A-Za-z0-9-]{1,60}$'),
  month        date not null check (month = date_trunc('month', month)::date),
  shares       jsonb not null check (jsonb_typeof(shares) = 'array' and jsonb_array_length(shares) between 1 and 60),
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  replaced_at  timestamptz
);
create unique index if not exists cost_splits_one_live on public.cost_splits (source) where replaced_at is null;
create index if not exists cost_splits_month_idx on public.cost_splits (month) where replaced_at is null;

alter table public.cost_splits enable row level security;
drop policy if exists "cost_splits read" on public.cost_splits;
create policy "cost_splits read" on public.cost_splits for select to authenticated using (public.is_main_admin());
revoke all on public.cost_splits from anon, authenticated;
grant select on public.cost_splits to authenticated;

-- p_shares: [{"class_id": uuid, "bp": 1..10000}] in basis points (100 = 1%), each class once,
-- at most 10000 in all, so an equal three-way split is exactly 3334 + 3333 + 3333.
-- An empty array removes the split, so the cost goes back to unallocated.
create or replace function public.save_cost_split(p_source text, p_month date, p_shares jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  total integer;
  n integer;
  distinct_n integer;
begin
  if not public.is_main_admin() then
    raise exception 'Only main admins split costs.' using errcode = '42501';
  end if;
  if p_source !~ '^(print|post|expense|staff):[A-Za-z0-9-]{1,60}$' then
    raise exception 'Unknown cost.' using errcode = 'P0001';
  end if;
  if (p_source like 'expense:%' and exists (
        select 1 from public.expense_requests e where e.id::text = substr(p_source, 9) and e.class_id is not null))
     or (p_source like 'print:%' and exists (
        select 1 from public.tute_print_jobs j join public.class_tutes t on t.id = j.tute_id
        where j.id::text = substr(p_source, 7) and t.class_id is not null)) then
    raise exception 'This cost already belongs to one class.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_shares) <> 'array' then
    raise exception 'Choose the classes and their shares.' using errcode = 'P0001';
  end if;

  select count(*), count(distinct s ->> 'class_id'), coalesce(sum((s ->> 'bp')::integer), 0)
    into n, distinct_n, total
  from jsonb_array_elements(p_shares) s;
  if n > 0 then
    if n <> distinct_n then
      raise exception 'Each class can have one share.' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from jsonb_array_elements(p_shares) s
      where coalesce(s ->> 'bp', '') !~ '^[0-9]{1,5}$' or (s ->> 'bp')::integer not between 1 and 10000
         or not exists (select 1 from public.fee_classes c where c.id::text = s ->> 'class_id')
    ) then
      raise exception 'Each share needs a class and a share above 0.' using errcode = 'P0001';
    end if;
    if total > 10000 then
      raise exception 'The shares add up to more than 100%%.' using errcode = 'P0001';
    end if;
  end if;

  update public.cost_splits set replaced_at = now() where source = p_source and replaced_at is null;
  if n > 0 then
    insert into public.cost_splits (source, month, shares, created_by)
    values (p_source, date_trunc('month', p_month)::date, p_shares, (select auth.uid()));
  end if;
end;
$$;
revoke execute on function public.save_cost_split(text, date, jsonb) from public, anon;
grant execute on function public.save_cost_split(text, date, jsonb) to authenticated;

-- Itemised costs for one calendar month, each with a stable source id, its direct class if it
-- has one (a class's own tute, an expense for one class), and the batch it served.
create or replace function public.money_cost_items(p_month date)
returns table (source text, kind text, label text, amount numeric, class_id uuid, batch_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  m date := date_trunc('month', p_month)::date;
begin
  if not public.is_main_admin() then
    raise exception 'Only main admins can see money.' using errcode = '42501';
  end if;
  return query
  select 'print:' || j.id::text, 'printing', 'Printing · ' || coalesce(t.name, 'tute'), j.cost, t.class_id, t.batch_id
  from public.tute_print_jobs j
  left join public.class_tutes t on t.id = j.tute_id
  where j.status <> 'cancelled' and j.cost is not null
    and date_trunc('month', coalesce(j.received_at, j.created_at) at time zone 'Asia/Colombo')::date = m
  union all
  select 'post:' || r.id::text, 'postage', 'Speed Post · ' || coalesce(b.name, 'batch'), r.receipt_total, null::uuid, r.batch_id
  from public.post_rounds r
  left join public.batches b on b.id = r.batch_id
  where r.status <> 'cancelled' and r.month = m and r.receipt_total is not null
  union all
  select 'expense:' || e.id::text, 'expense', e.title, e.actual_amount, e.class_id, null::uuid
  from public.expense_requests e
  where e.state in ('accepted', 'reimbursed') and date_trunc('month', e.spent_on)::date = m;
end;
$$;
revoke all on function public.money_cost_items(date) from public, anon, authenticated;
grant execute on function public.money_cost_items(date) to authenticated;

-- 3. Equipment custody --------------------------------------------------------------------

create table if not exists public.equipment_assets (
  id          uuid primary key default gen_random_uuid(),
  tag         text not null check (char_length(btrim(tag)) between 1 and 40),
  name        text not null check (char_length(btrim(name)) between 1 and 120),
  notes       text not null default '' check (char_length(notes) <= 500),
  state       text not null default 'available'
              check (state in ('available', 'offered', 'held', 'repair', 'lost', 'retired')),
  condition   text not null default 'good' check (condition in ('good', 'fair', 'damaged')),
  -- offered: who it is offered to. held: who has it.
  holder_id   uuid references public.profiles (id) on delete set null,
  due_on      date,
  version     integer not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint equipment_holder_matches check ((state in ('offered', 'held')) = (holder_id is not null))
);
create unique index if not exists equipment_assets_tag_unique on public.equipment_assets (lower(btrim(tag)));
create index if not exists equipment_assets_holder_idx on public.equipment_assets (holder_id) where holder_id is not null;

create table if not exists public.equipment_events (
  id          bigint generated always as identity primary key,
  asset_id    uuid not null references public.equipment_assets (id) on delete cascade,
  event       text not null check (event in ('created', 'edited', 'offer', 'acknowledge', 'decline', 'return', 'damage', 'loss', 'repair', 'retire')),
  actor_id    uuid references public.profiles (id) on delete set null,
  member_id   uuid references public.profiles (id) on delete set null,
  condition   text check (condition in ('good', 'fair', 'damaged')),
  due_on      date,
  note        text not null default '' check (char_length(note) <= 500),
  created_at  timestamptz not null default now()
);
create index if not exists equipment_events_asset_idx on public.equipment_events (asset_id, created_at desc);

alter table public.equipment_assets enable row level security;
alter table public.equipment_events enable row level security;

drop policy if exists "equipment_assets read" on public.equipment_assets;
create policy "equipment_assets read" on public.equipment_assets for select to authenticated
  using (public.has_page('equipment') or holder_id = (select auth.uid()));
drop policy if exists "equipment_events read" on public.equipment_events;
create policy "equipment_events read" on public.equipment_events for select to authenticated
  using (public.has_page('equipment') or member_id = (select auth.uid()));
revoke all on public.equipment_assets, public.equipment_events from anon, authenticated;
grant select on public.equipment_assets, public.equipment_events to authenticated;

create or replace function public.save_asset(p_id uuid, p_tag text, p_name text, p_notes text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  if not public.has_page('equipment', true) then
    raise exception 'You can''t edit equipment.' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.equipment_assets a
    where lower(btrim(a.tag)) = lower(btrim(p_tag)) and a.id is distinct from p_id
  ) then
    raise exception 'Another item already has the tag %.', btrim(p_tag) using errcode = '23505';
  end if;
  if p_id is null then
    insert into public.equipment_assets (tag, name, notes) values (btrim(p_tag), btrim(p_name), coalesce(p_notes, ''))
    returning id into new_id;
    insert into public.equipment_events (asset_id, event, actor_id) values (new_id, 'created', (select auth.uid()));
    return new_id;
  end if;
  update public.equipment_assets set tag = btrim(p_tag), name = btrim(p_name), notes = coalesce(p_notes, ''),
    version = version + 1, updated_at = now()
  where id = p_id;
  if not found then
    raise exception 'Item not found.' using errcode = 'P0001';
  end if;
  insert into public.equipment_events (asset_id, event, actor_id) values (p_id, 'edited', (select auth.uid()));
  return p_id;
end;
$$;

-- One move of an item. Editors offer, take back, send to repair and retire. The member it is
-- offered to acknowledges or declines; the holder can report damage or loss and hand it back.
create or replace function public.move_asset(
  p_asset uuid, p_version integer, p_event text, p_member uuid default null,
  p_condition text default null, p_due date default null, p_note text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  editor boolean := public.has_page('equipment', true);
  a public.equipment_assets;
  next_state text;
  next_holder uuid;
  next_condition text;
  next_due date;
begin
  select * into a from public.equipment_assets where id = p_asset for update;
  if not found then
    raise exception 'Item not found.' using errcode = 'P0001';
  end if;
  if a.version <> p_version then
    raise exception 'This item changed. Refresh and try again.' using errcode = '40001';
  end if;
  next_state := a.state;
  next_holder := a.holder_id;
  next_condition := coalesce(p_condition, a.condition);
  next_due := a.due_on;

  if p_event = 'offer' then
    if not editor then raise exception 'You can''t issue equipment.' using errcode = '42501'; end if;
    if a.state <> 'available' then
      raise exception 'This item isn''t free to issue.' using errcode = 'P0001';
    end if;
    if a.condition = 'damaged' then
      raise exception 'Repair this item before issuing it.' using errcode = 'P0001';
    end if;
    if p_member is null or not exists (select 1 from public.profiles where id = p_member and is_active) then
      raise exception 'Choose an active member.' using errcode = 'P0001';
    end if;
    next_state := 'offered'; next_holder := p_member; next_due := p_due;
  elsif p_event in ('acknowledge', 'decline') then
    if a.state <> 'offered' or a.holder_id is distinct from me then
      raise exception 'This item isn''t offered to you.' using errcode = '42501';
    end if;
    if p_event = 'acknowledge' then
      next_state := 'held';
    else
      next_state := 'available'; next_holder := null; next_due := null;
    end if;
  elsif p_event = 'return' then
    if a.state not in ('offered', 'held', 'repair') then
      raise exception 'This item isn''t out.' using errcode = 'P0001';
    end if;
    if not (editor or (a.state = 'held' and a.holder_id = me)) then
      raise exception 'Only the holder or an equipment editor can return it.' using errcode = '42501';
    end if;
    if a.state = 'repair' then
      next_condition := coalesce(p_condition, 'good');
    end if;
    next_holder := null; next_due := null;
    next_state := case when next_condition = 'damaged' then 'repair' else 'available' end;
  elsif p_event = 'damage' then
    if not (editor or (a.state = 'held' and a.holder_id = me)) then
      raise exception 'Only the holder or an equipment editor can report damage.' using errcode = '42501';
    end if;
    if a.state in ('lost', 'retired') then
      raise exception 'This item is no longer in use.' using errcode = 'P0001';
    end if;
    next_condition := 'damaged';
  elsif p_event = 'loss' then
    if not (editor or (a.state = 'held' and a.holder_id = me)) then
      raise exception 'Only the holder or an equipment editor can report a loss.' using errcode = '42501';
    end if;
    if a.state in ('lost', 'retired') then
      raise exception 'This item is no longer in use.' using errcode = 'P0001';
    end if;
    -- The last holder stays in the history; the item has no holder now.
    next_state := 'lost'; next_holder := null; next_due := null;
  elsif p_event = 'repair' then
    if not editor then raise exception 'You can''t send equipment to repair.' using errcode = '42501'; end if;
    if a.state not in ('available', 'held') then
      raise exception 'Take the item back first.' using errcode = 'P0001';
    end if;
    next_state := 'repair'; next_holder := null; next_due := null;
  elsif p_event = 'retire' then
    if not editor then raise exception 'You can''t retire equipment.' using errcode = '42501'; end if;
    if a.state in ('offered', 'held') then
      raise exception 'Take the item back before retiring it.' using errcode = 'P0001';
    end if;
    next_state := 'retired'; next_holder := null; next_due := null;
  else
    raise exception 'Unknown move.' using errcode = 'P0001';
  end if;

  update public.equipment_assets set state = next_state, holder_id = next_holder, condition = next_condition,
    due_on = next_due, version = version + 1, updated_at = now()
  where id = p_asset;
  insert into public.equipment_events (asset_id, event, actor_id, member_id, condition, due_on, note)
  values (p_asset, p_event, me, coalesce(p_member, a.holder_id), p_condition, p_due, left(coalesce(p_note, ''), 500));

  if p_event = 'offer' then
    perform public.notify(p_member, 'equipment', 'Equipment for you: ' || a.name,
      'Confirm you have ' || a.tag || ' on your profile.', '/profile#equipment', null);
  end if;
end;
$$;

-- Bell reminders for items past their return date, once a day per item.
create or replace function public.remind_equipment_returns()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Colombo')::date;
  n integer := 0;
  a record;
begin
  for a in
    select id, tag, name, holder_id, due_on from public.equipment_assets
    where state = 'held' and due_on is not null and due_on < today
      and (holder_id = (select auth.uid()) or public.has_page('equipment'))
  loop
    perform public.notify(a.holder_id, 'equipment', 'Return ' || a.name,
      a.tag || ' was due back on ' || to_char(a.due_on, 'DD Mon') || '.', '/profile#equipment',
      'equipment-due:' || a.id::text || ':' || today::text);
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Names of everyone in the equipment records, including deactivated accounts, so an item still
-- out with someone who left stays visible to equipment editors.
create or replace function public.equipment_people()
returns table (id uuid, name text, is_active boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, coalesce(nullif(btrim(p.full_name), ''), 'Unnamed member'), p.is_active
  from public.profiles p
  where public.has_page('equipment')
    and (exists (select 1 from public.equipment_assets a where a.holder_id = p.id)
         or exists (select 1 from public.equipment_events e where e.member_id = p.id));
$$;
revoke execute on function public.equipment_people() from public, anon;
grant execute on function public.equipment_people() to authenticated;

revoke execute on function public.save_asset(uuid, text, text, text) from public, anon;
grant execute on function public.save_asset(uuid, text, text, text) to authenticated;
revoke execute on function public.move_asset(uuid, integer, text, uuid, text, date, text) from public, anon;
grant execute on function public.move_asset(uuid, integer, text, uuid, text, date, text) to authenticated;
revoke execute on function public.remind_equipment_returns() from public, anon;
grant execute on function public.remind_equipment_returns() to authenticated;

-- 4. The equipment page key. Members can be given it like the other member pages.
create or replace function public.has_page(p_page text, p_edit boolean default false)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when coalesce((select auth.jwt() ->> 'aal'), '') <> 'aal2'
           and not (
             (p_page = 'al_results'
              or (p_page = 'marks' and coalesce(p.page_access ->> 'student_details', 'none') = 'none'))
             and not p.is_admin
             and not exists (
               select 1
               from auth.mfa_factors f
               where f.user_id = p.id
                 and f.factor_type::text = 'totp'
                 and f.status::text = 'verified'
             )
           ) then false
      when p.is_admin and p.is_main_admin then true
      when p.is_admin then
        case coalesce(p.page_access ->> p_page, 'edit')
          when 'edit' then true
          when 'view' then not p_edit
          else false
        end
      when p_page = any (array['papers', 'tasks', 'classes', 'notices', 'student_results', 'students', 'fee_reminders', 'tutes', 'post', 'class_ops', 'al_results', 'student_details', 'marks', 'roster', 'guides', 'equipment']) then
        case p.page_access ->> p_page
          when 'edit' then true
          when 'view' then not p_edit
          else false
        end
      else false
    end
    from public.profiles p
    where p.id = (select auth.uid()) and p.is_active
  ), false);
$$;
