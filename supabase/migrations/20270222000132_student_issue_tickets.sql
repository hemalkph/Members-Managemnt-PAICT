-- =============================================================================
-- Student issues work like the Excel sheet
--
--   1. Every issue has a ticket number, 27MRISS-00149, one series per exam year. The numbers of the sheet stay, new
--      issues go on from the last one, and the database gives the number, so two people never get the same.
--   2. The sheet's four statuses: Pending, In Progress, Blocked, Resolved.
--   3. Everybody on the list changes the status, the person, the category, the waybill and the student ID of any issue.
--      Each change is kept with a name, a time, and what was there before. Nobody changes another person's words.
--
-- Every issue already here stays. Safe to run twice.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Columns
-- -----------------------------------------------------------------------------
alter table public.student_issues
  add column if not exists ticket       text,
  add column if not exists status       text not null default 'pending',
  add column if not exists waybill      text,
  -- The newest note and the newest step, so the sheet shows them without reading every entry.
  add column if not exists last_note    text,
  add column if not exists last_note_by text,
  add column if not exists last_step    jsonb;

alter table public.student_issue_entries
  add column if not exists field     text,
  add column if not exists old_value text,
  add column if not exists new_value text;

alter table public.student_issues drop constraint if exists student_issues_status_check;
alter table public.student_issues add constraint student_issues_status_check
  check (status in ('pending', 'in_progress', 'blocked', 'resolved'));
alter table public.student_issues drop constraint if exists student_issues_waybill_check;
alter table public.student_issues add constraint student_issues_waybill_check check (char_length(waybill) <= 40);
alter table public.student_issues drop constraint if exists student_issues_kind_check;
alter table public.student_issues add constraint student_issues_kind_check
  check (kind in ('tute', 'post', 'payment', 'lms', 'paper', 'returned', 'other'));
alter table public.student_issue_entries drop constraint if exists student_issue_entries_kind_check;
alter table public.student_issue_entries add constraint student_issue_entries_kind_check
  check (kind in ('recorded', 'took', 'passed', 'put_back', 'note', 'later', 'sent', 'solved', 'reopened', 'changed', 'removed', 'set'));

-- The last number given in each exam year. Nobody reads or writes it directly.
create table if not exists public.student_issue_counters (
  exam_year integer primary key,
  last      integer not null
);
alter table public.student_issue_counters enable row level security;
revoke all on table public.student_issue_counters from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Ticket numbers, and the status and the old open/solved mark always agree
-- -----------------------------------------------------------------------------
create or replace function public.student_issue_next_ticket(p_year integer)
returns text
language sql
security definer
set search_path = ''
as $$
  insert into public.student_issue_counters as c (exam_year, last)
  values (coalesce(p_year, extract(year from public.colombo_today())::integer), 101)
  on conflict (exam_year) do update set last = c.last + 1
  returning right(c.exam_year::text, 2) || 'MRISS-' || lpad(c.last::text, greatest(5, length(c.last::text)), '0');
$$;

create or replace function public.student_issue_before()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  y integer;
  n integer;
begin
  if tg_op = 'UPDATE' then
    new.ticket := coalesce(old.ticket, new.ticket);
    if new.status is distinct from old.status then
      new.state := case when new.status = 'resolved' then 'solved' else 'open' end;
    elsif new.state is distinct from old.state then
      new.status := case when new.state = 'solved' then 'resolved' else 'pending' end;
    end if;
    return new;
  end if;

  if new.state = 'solved' then
    new.status := 'resolved';
  elsif new.status = 'resolved' then
    new.state := 'solved';
  end if;
  -- Sent or brought in a second time: this row is not going to be added, so it uses no number.
  select x.ticket into new.ticket from public.student_issues x where x.id = new.id or x.sheet_ref = new.sheet_ref limit 1;
  if new.ticket is not null then
    return new;
  end if;
  if new.sheet_ref ~ '^[0-9]{2}MRISS-[0-9]{5,8}$' then
    y := 2000 + left(new.sheet_ref, 2)::integer;
    n := split_part(new.sheet_ref, '-', 2)::integer;
    insert into public.student_issue_counters as c (exam_year, last) values (y, n)
      on conflict (exam_year) do update set last = greatest(c.last, excluded.last);
    if not exists (select 1 from public.student_issues x where x.ticket = new.sheet_ref) then
      new.ticket := new.sheet_ref;
    end if;
  end if;
  new.ticket := coalesce(new.ticket, public.student_issue_next_ticket(new.exam_year));
  return new;
end;
$$;

-- The rows already here: the number and the status they have in the sheet.
update public.student_issues set status = 'resolved' where state = 'solved' and status <> 'resolved';
update public.student_issues set ticket = sheet_ref where ticket is null and sheet_ref ~ '^[0-9]{2}MRISS-[0-9]{5,8}$';
insert into public.student_issue_counters as c (exam_year, last)
  select 2000 + left(i.ticket, 2)::integer, max(split_part(i.ticket, '-', 2)::integer)
  from public.student_issues i
  where i.ticket is not null
  group by 1
  on conflict (exam_year) do update set last = greatest(c.last, excluded.last);
do $$
declare
  r record;
begin
  for r in select i.id, i.exam_year from public.student_issues i where i.ticket is null order by i.no loop
    update public.student_issues set ticket = public.student_issue_next_ticket(r.exam_year) where id = r.id;
  end loop;
end;
$$;
update public.student_issues i set waybill = left(btrim(i.sheet ->> 'Waybill Number'), 40)
  where i.waybill is null and btrim(coalesce(i.sheet ->> 'Waybill Number', '')) <> ''
    and not exists (select 1 from public.student_issue_entries e where e.issue_id = i.id and e.field = 'waybill');
update public.student_issues i set kind = 'returned'
  where i.kind = 'post' and i.sheet ->> 'Category' ~* 'return'
    and not exists (select 1 from public.student_issue_entries e where e.issue_id = i.id and (e.field = 'kind' or e.kind = 'changed'));

alter table public.student_issues alter column ticket set not null;
create unique index if not exists student_issues_ticket_key on public.student_issues (ticket);
create index if not exists student_issues_student_no_idx on public.student_issues (student_no);
create index if not exists student_issues_updated_idx on public.student_issues (updated_at) where removed_at is null;

drop trigger if exists student_issue_before on public.student_issues;
create trigger student_issue_before before insert or update on public.student_issues
  for each row execute function public.student_issue_before();

-- -----------------------------------------------------------------------------
-- 3. The newest note and step of an issue, kept on its row
-- -----------------------------------------------------------------------------
create or replace function public.student_issue_newest(p_issue uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.student_issues i
    set last_note = coalesce(n.body, nullif(btrim(i.sheet ->> 'Notes'), '')),
        last_note_by = n.author_name,
        last_step = coalesce(s.step, case when btrim(coalesce(i.sheet ->> 'Last Action Taken', '')) <> ''
          then jsonb_build_object('kind', 'sheet', 'body', btrim(i.sheet ->> 'Last Action Taken')) end)
    from (select 1) one
    left join lateral (
      select e.body, e.author_name from public.student_issue_entries e
      where e.issue_id = p_issue and e.kind = 'note' and e.removed_at is null order by e.id desc limit 1
    ) n on true
    left join lateral (
      select jsonb_build_object('kind', e.kind, 'by', e.author_name, 'at', e.at, 'to', e.to_name,
        'field', e.field, 'old', e.old_value, 'new', e.new_value) as step
      from public.student_issue_entries e
      where e.issue_id = p_issue and not e.from_sheet and e.removed_at is null order by e.id desc limit 1
    ) s on true
    where i.id = p_issue;
$$;

create or replace function public.student_issue_entry_after()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.student_issue_newest(new.issue_id);
  return null;
end;
$$;
drop trigger if exists student_issue_entry_after on public.student_issue_entries;
create trigger student_issue_entry_after after insert or update on public.student_issue_entries
  for each row execute function public.student_issue_entry_after();

do $$
begin
  perform public.student_issue_newest(i.id) from public.student_issues i;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. A new issue, and changing one cell
-- -----------------------------------------------------------------------------
-- Returns the ticket number. The page makes the id, so sending the same issue twice saves it once.
create or replace function public.student_issue_new(
  p_id uuid,
  p_year integer,
  p_name text,
  p_phone text,
  p_student_no text,
  p_kind text,
  p_details text,
  p_for uuid default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_year is null then
    raise exception 'Choose the exam year.' using errcode = '22023';
  end if;
  perform public.student_issue_add(p_id, p_name, p_phone, p_student_no, p_year, p_kind, p_details, '{}', p_for);
  return (select i.ticket from public.student_issues i where i.id = p_id);
end;
$$;

create or replace function public.student_issue_was(i public.student_issues)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object('state', i.state, 'holder', i.holder, 'held_at', i.held_at, 'later_until', i.later_until,
    'tutes_done', to_jsonb(i.tutes_done), 'solved_by', i.solved_by, 'solved_at', i.solved_at,
    'waiting_since', i.waiting_since, 'removed_at', i.removed_at,
    'status', i.status, 'waybill', i.waybill, 'student_no', i.student_no, 'kind', i.kind, 'phone', i.phone);
$$;

create or replace function public.student_issue_tell(p_to uuid, p_issue public.student_issues)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_to is null or p_to = (select auth.uid()) then
    return;
  end if;
  perform public.notify(p_to, 'issue.passed',
    coalesce(public.profile_name((select auth.uid())), 'Someone') || ' gave you ' || p_issue.ticket,
    p_issue.student_name || case when p_issue.details <> '' then ', ' || p_issue.details
                                 when cardinality(p_issue.tutes) > 0 then ', ' || array_to_string(p_issue.tutes, ', ') else '' end,
    '/admin/issues?open=' || p_issue.id, null);
end;
$$;

-- One cell of one issue. p_from is what the person saw: when somebody else changed it a moment before, nothing is
-- written and the answer says what is there now and who did it. Every change keeps the old value.
create or replace function public.student_issue_set(p_id uuid, p_field text, p_from text, p_to text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  r text := public.student_issues_need();
  i public.student_issues;
  was jsonb;
  now_is text;
  want text := nullif(btrim(coalesce(p_to, '')), '');
  person uuid;
begin
  select * into i from public.student_issues where id = p_id and removed_at is null for update;
  if i.id is null then
    raise exception 'This issue is not there any more.' using errcode = '22023';
  end if;
  now_is := case p_field when 'status' then i.status when 'holder' then i.holder::text when 'kind' then i.kind
    when 'waybill' then i.waybill when 'student_no' then i.student_no when 'phone' then i.phone end;
  if now_is is not distinct from want and p_field in ('status', 'holder', 'kind', 'waybill', 'student_no', 'phone') then
    return jsonb_build_object('saved', true, 'value', now_is);
  end if;
  if now_is is distinct from nullif(p_from, '') then
    return jsonb_build_object('saved', false, 'value', now_is, 'by', i.last_step ->> 'by');
  end if;
  if not coalesce(case p_field
    when 'status' then want in ('pending', 'in_progress', 'blocked', 'resolved')
    when 'kind' then want in ('tute', 'post', 'payment', 'lms', 'paper', 'returned', 'other')
    when 'holder' then want is null or public.student_issues_on_team(want::uuid)
    when 'waybill' then want is null or char_length(want) <= 40
    when 'student_no' then want is null or want ~ '^[0-9]{4,10}$'
    when 'phone' then want ~ '^[0-9]{9,15}$'
  end, false) then
    raise exception '%', case p_field when 'holder' then 'This person is not on Student issues any more.'
      when 'student_no' then 'A student ID has only digits.' when 'phone' then 'Check the WhatsApp number.'
      else 'This could not be saved.' end using errcode = '22023';
  end if;
  -- A missing number can be added by anybody. One that somebody wrote is theirs to correct.
  if p_field = 'phone' and i.phone is not null
     and not (i.created_by is not distinct from me or (i.created_by is null and r = 'owner')) then
    raise exception 'Only the person who recorded this can change the number.' using errcode = '42501';
  end if;

  was := public.student_issue_was(i);
  person := case when p_field = 'holder' then want::uuid
                 -- Working on it or finishing it with nobody's name on it puts mine there.
                 when p_field = 'status' and want in ('in_progress', 'resolved') then coalesce(i.holder, me)
                 else i.holder end;
  update public.student_issues x
    set status = case when p_field = 'status' then want else x.status end,
        kind = case when p_field = 'kind' then want else x.kind end,
        waybill = case when p_field = 'waybill' then want else x.waybill end,
        student_no = case when p_field = 'student_no' then want else x.student_no end,
        phone = case when p_field = 'phone' then want else x.phone end,
        holder = person,
        held_at = case when person is null then null when person is distinct from i.holder then now() else x.held_at end,
        later_until = case when p_field in ('status', 'holder') then null else x.later_until end,
        solved_by = case when p_field <> 'status' then x.solved_by when want = 'resolved' then me end,
        solved_at = case when p_field <> 'status' then x.solved_at when want = 'resolved' then now() end,
        -- The student came back, so the waiting starts again today.
        waiting_since = case when p_field = 'status' and i.status = 'resolved' then public.colombo_today() else x.waiting_since end,
        updated_at = now()
    where x.id = p_id
    returning * into i;

  insert into public.student_issue_entries
    (issue_id, kind, author, author_name, to_user, to_name, field, old_value, new_value, was)
  values (p_id,
    case when p_field = 'holder' then case when want is null then 'put_back' when person = me then 'took' else 'passed' end
         when p_field = 'status' and want = 'resolved' then 'solved'
         when p_field = 'status' and now_is = 'resolved' then 'reopened'
         else 'set' end,
    me, left(coalesce(public.profile_name(me), 'Someone'), 200),
    case when p_field = 'holder' then person end, case when p_field = 'holder' then public.profile_name(person) end,
    p_field, now_is, want, was);
  if p_field = 'holder' then
    perform public.student_issue_tell(person, i);
  end if;
  return jsonb_build_object('saved', true, 'value', want) || case when p_field = 'student_no' and want is not null
    then jsonb_build_object('student', (select min(m.full_name) from public.mark_students m where m.student_no = want)) else '{}' end;
end;
$$;

create or replace function public.student_issues_undo(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  issue uuid;
  e public.student_issue_entries;
  n integer := 0;
begin
  perform public.student_issues_need();
  for issue in select x.id from public.student_issues x where x.id = any (p_ids) order by x.id for update loop
    select * into e from public.student_issue_entries x
      where x.issue_id = issue and x.removed_at is null order by x.id desc limit 1;
    if e.id is null or e.author is distinct from me or e.was is null or e.at < now() - interval '10 minutes' then
      continue;
    end if;
    update public.student_issue_entries set removed_at = now() where id = e.id;
    if e.kind = 'recorded' then
      update public.student_issues set removed_at = now(), updated_at = now() where id = issue;
    else
      update public.student_issues x
        set state = e.was ->> 'state',
            -- Steps written before this migration do not have these.
            status = case when e.was ? 'status' then e.was ->> 'status' else x.status end,
            waybill = case when e.was ? 'status' then e.was ->> 'waybill' else x.waybill end,
            student_no = case when e.was ? 'status' then e.was ->> 'student_no' else x.student_no end,
            kind = case when e.was ? 'status' then e.was ->> 'kind' else x.kind end,
            phone = case when e.was ? 'status' then e.was ->> 'phone' else x.phone end,
            holder = (select p.id from public.profiles p where p.id = (e.was ->> 'holder')::uuid),
            held_at = (e.was ->> 'held_at')::timestamptz,
            later_until = (e.was ->> 'later_until')::date,
            tutes_done = array(select jsonb_array_elements_text(e.was -> 'tutes_done')),
            solved_by = (select p.id from public.profiles p where p.id = (e.was ->> 'solved_by')::uuid),
            solved_at = (e.was ->> 'solved_at')::timestamptz,
            waiting_since = (e.was ->> 'waiting_since')::date,
            removed_at = (e.was ->> 'removed_at')::timestamptz,
            updated_at = now()
        where x.id = issue;
    end if;
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. What the page reads
-- -----------------------------------------------------------------------------
create or replace function public.student_issues_setup()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r text := public.student_issues_need();
  week timestamptz := (public.colombo_today() - 6)::timestamp at time zone 'Asia/Colombo';
begin
  return jsonb_build_object(
    'role', r,
    'team', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', public.profile_name(p.id), 'job', m.job, 'owner', p.is_admin and p.is_main_admin,
        'solved_week', (select count(*) from public.student_issue_entries e
                        where e.author = p.id and e.kind = 'solved' and e.removed_at is null and e.at >= week)
      ) order by (p.is_admin and p.is_main_admin), public.profile_name(p.id)), '[]')
      from public.profiles p
      left join public.student_issue_members m on m.user_id = p.id
      where p.is_active and (m.user_id is not null or (p.is_admin and p.is_main_admin))
    ),
    'tutes', (select coalesce(jsonb_agg(t.name order by t.name), '[]') from public.class_tutes t where t.is_active),
    -- Issues without a student ID whose name and exam year fit exactly one student we know. A person confirms each one.
    'guesses', (
      select coalesce(jsonb_object_agg(g.id, g.student_no), '{}')
      from (
        select i.id, min(m.student_no) as student_no
        from public.student_issues i
        join public.mark_students m on lower(m.full_name) = lower(i.student_name) and m.exam_year = i.exam_year and m.student_no is not null
        where i.student_no is null and i.removed_at is null
        group by i.id
        having count(distinct m.student_no) = 1
      ) g
    )
  );
end;
$$;

-- Search by ticket, name, number or student ID.
create or replace function public.student_issues_find(p_q text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  q text := lower(btrim(regexp_replace(coalesce(p_q, ''), '\s+', ' ', 'g')));
  digits text := regexp_replace(q, '\D', '', 'g');
  by_number boolean;
  tail text;
  words text[];
begin
  perform public.student_issues_need();
  by_number := q ~ '^[0-9 +()-]+$' and length(digits) >= 4;
  if not by_number and length(q) < 2 then
    return jsonb_build_object('students', '[]'::jsonb, 'issues', '[]'::jsonb);
  end if;
  -- 0771234567, 94771234567 and 771234567 are one number.
  tail := case when length(digits) > 9 then right(digits, 9) else regexp_replace(digits, '^(94|0)', '') end;
  select array_agg('%' || replace(replace(replace(w, '\', '\\'), '%', '\%'), '_', '\_') || '%') into words
    from unnest(string_to_array(q, ' ')) w;

  return (
    with src as (
      select f.full_name as name, coalesce(f.whatsapp_norm, f.mobile_norm) as phone, null::text as no,
             substring(b.name from '20\d\d')::integer as year, c.name as place, 1 as rank, f.month as seen
        from public.fee_month_students f
        join public.fee_classes c on c.id = f.class_id
        join public.batches b on b.id = c.batch_id
      union all
      select p.full_name, coalesce(p.phone1, p.whatsapp), null, substring(b.name from '20\d\d')::integer, 'Speed Post', 2, r.month
        from public.post_parcels p
        join public.post_rounds r on r.id = p.round_id
        join public.batches b on b.id = r.batch_id
      union all
      select a.full_name, coalesce(a.whatsapp_norm, a.mobile_norm), null, c.exam_year, 'A/L Results', 3, null
        from public.al_students a
        join public.al_campaigns c on c.id = a.campaign_id
      union all
      select m.full_name, null, m.student_no, m.exam_year, 'Student details', 4, null from public.mark_students m
      union all
      select i.student_name, i.phone, i.student_no, i.exam_year, 'Earlier issue', 5, i.reported_on
        from public.student_issues i where i.removed_at is null
    ),
    hit as (
      select btrim(regexp_replace(s.name, '\s+', ' ', 'g')) as name, nullif(right(regexp_replace(coalesce(s.phone, ''), '\D', '', 'g'), 9), '') as p9,
             s.no, s.year, s.place, s.rank, s.seen
        from src s
        where case when by_number
          then right(regexp_replace(coalesce(s.phone, ''), '\D', '', 'g'), 9) like '%' || tail || '%' or s.no = digits
          else lower(s.name) like all (words) end
    ),
    people as (
      select (array_agg(h.name order by h.rank, h.seen desc nulls last))[1] as name, h.p9,
             (array_agg(h.year order by h.rank, h.seen desc nulls last) filter (where h.year is not null))[1] as year,
             (array_agg(h.no order by h.rank) filter (where h.no is not null))[1] as no,
             array_agg(distinct h.place) as places, min(h.rank) as rank
        from hit h
        group by h.p9, case when h.p9 is null then lower(h.name) || coalesce(h.year::text, '') else split_part(lower(h.name), ' ', 1) end
    ),
    best as (
      select p.name, p.p9, p.year, p.places,
             coalesce(p.no, (select max(m.student_no) from public.mark_students m
                             where lower(m.full_name) = lower(p.name) and m.exam_year = p.year having count(*) = 1)) as no
        from people p
        -- The same student without a number adds nothing to the one with it.
        where p.p9 is not null
           or not exists (select 1 from people o where o.p9 is not null and lower(o.name) = lower(p.name) and o.year is not distinct from p.year)
        order by (lower(p.name) like replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%') desc, p.rank, p.name
        limit 6
    )
    select jsonb_build_object(
      'students', (select coalesce(jsonb_agg(jsonb_build_object('name', b.name,
          'phone', case when length(b.p9) = 9 then '94' || b.p9 end, 'student_no', b.no, 'year', b.year, 'places', to_jsonb(b.places))), '[]') from best b),
      'issues', (select coalesce(jsonb_agg(to_jsonb(x) - 'sheet'), '[]') from (
          select i.* from public.student_issues i
          where i.removed_at is null
            and case when by_number
              then right(i.phone, 9) like '%' || tail || '%' or i.student_no = digits or right(i.ticket, length(digits)) = digits
              else lower(i.student_name) like all (words) or lower(i.ticket) = q or lower(i.sheet_ref) = q end
          order by (i.state = 'open') desc, i.reported_on desc, i.no desc limit 8) x)
    )
  );
end;
$$;

-- What we know about the student of an issue, found by number or by student ID.
create or replace function public.student_issue_about(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  p9 text;
  sid text;
begin
  perform public.student_issues_need();
  select right(i.phone, 9), i.student_no into p9, sid from public.student_issues i where i.id = p_id;
  if p9 is null and sid is null then
    return jsonb_build_object('paid', '[]'::jsonb, 'parcels', '[]'::jsonb, 'given', '[]'::jsonb, 'others', '[]'::jsonb);
  end if;
  return (
    with fees as (
      select f.class_id, f.month, f.student_key, c.name
        from public.fee_month_students f
        join public.fee_classes c on c.id = f.class_id
        where right(f.whatsapp_norm, 9) = p9 or right(f.mobile_norm, 9) = p9
    ),
    posted as (
      select p.id, r.month, p.status, p.tracking_no, r.handed_over_at
        from public.post_parcels p
        join public.post_rounds r on r.id = p.round_id
        where p.status <> 'void'
          and p9 in (right(regexp_replace(coalesce(p.phone1, ''), '\D', '', 'g'), 9),
                     right(regexp_replace(coalesce(p.phone2, ''), '\D', '', 'g'), 9),
                     right(regexp_replace(coalesce(p.whatsapp, ''), '\D', '', 'g'), 9))
        order by r.month desc, r.created_at desc
        limit 4
    )
    select jsonb_build_object(
      'paid', (select coalesce(jsonb_agg(jsonb_build_object('class', x.name, 'months', x.months) order by x.name), '[]')
               from (select f.name, jsonb_agg(distinct f.month) as months from fees f group by f.name) x),
      'parcels', (select coalesce(jsonb_agg(jsonb_build_object('month', p.month, 'status', p.status, 'tracking', p.tracking_no,
                    'handed_over_at', p.handed_over_at,
                    'tutes', (select coalesce(jsonb_agg(distinct t.name), '[]') from public.post_parcel_items it
                              join public.class_tutes t on t.id = it.tute_id where it.parcel_id = p.id)) order by p.month desc), '[]') from posted p),
      'given', (select coalesce(jsonb_agg(distinct jsonb_build_object('tute', t.name, 'owed', s.owed, 'on', (s.given_at at time zone 'Asia/Colombo')::date)), '[]')
                from fees f
                join public.tute_slip_items s on s.class_id = f.class_id and s.month = f.month and s.student_key = f.student_key and s.taken_back_at is null
                join public.class_tutes t on t.id = s.tute_id),
      'others', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'ticket', o.ticket, 'kind', o.kind, 'details', o.details, 'tutes', o.tutes,
                    'state', o.state, 'status', o.status, 'reported_on', o.reported_on) order by o.reported_on desc, o.no desc), '[]')
                 from public.student_issues o where (right(o.phone, 9) = p9 or o.student_no = sid) and o.id <> p_id and o.removed_at is null)
    )
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. The Excel sheet
-- -----------------------------------------------------------------------------
-- A number the page already gave to another issue is not used twice: that row gets the next free one, and the answer
-- lists it in "renumbered".
create or replace function public.student_issues_import(p_rows jsonb, p_people jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  i public.student_issues;
  who uuid;
  added integer := 0;
  updated integer := 0;
  same integer := 0;
  renumbered jsonb := '[]';
  st text;
begin
  perform public.student_issues_need(true);
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 5000 then
    raise exception 'This sheet could not be read.' using errcode = '22023';
  end if;
  for r in
    select * from jsonb_to_recordset(p_rows) as x(ref text, year integer, name text, phone text, kind text, details text,
      tutes text[], reported_on date, solved boolean, person text, waybill text, status text, sheet jsonb)
  loop
    who := nullif(p_people ->> coalesce(r.person, ''), '')::uuid;
    if who is not null and not public.student_issues_on_team(who) then
      who := null;
    end if;
    i := null;
    st := case when r.solved then 'resolved' when r.status in ('in_progress', 'blocked') then r.status else 'pending' end;
    insert into public.student_issues
      (exam_year, student_name, phone, kind, details, tutes, tutes_done, reported_on, waiting_since, state, status, waybill, holder, solved_by, sheet_ref, sheet)
    values (r.year, btrim(r.name), nullif(r.phone, ''), r.kind, btrim(coalesce(r.details, '')), public.student_issue_tutes(r.tutes),
      case when r.solved then public.student_issue_tutes(r.tutes) else '{}' end, r.reported_on, r.reported_on,
      case when r.solved then 'solved' else 'open' end, st, nullif(btrim(coalesce(r.waybill, '')), ''), who,
      case when r.solved then who end, r.ref, r.sheet)
    on conflict (sheet_ref) do nothing
    returning * into i;

    if i.id is not null then
      insert into public.student_issue_entries (issue_id, kind, author_name, at, from_sheet)
        values (i.id, 'recorded', 'Excel sheet', r.reported_on::timestamp at time zone 'Asia/Colombo', true);
      added := added + 1;
      -- The number was already given to another issue here, or the row had none.
      if i.ticket <> r.ref then
        renumbered := renumbered || jsonb_build_object('ref', r.ref, 'ticket', i.ticket);
      end if;
    else
      select * into i from public.student_issues where sheet_ref = r.ref for update;
      -- Touched here means the page is the truth now, whatever the sheet says.
      if i.state <> 'open' or i.removed_at is not null
         or exists (select 1 from public.student_issue_entries e where e.issue_id = i.id and not e.from_sheet and e.removed_at is null)
         or not (r.solved or i.status <> st or (i.holder is null and who is not null)) then
        same := same + 1;
        continue;
      end if;
      update public.student_issues x
        set status = st, waybill = coalesce(nullif(btrim(coalesce(r.waybill, '')), ''), x.waybill), holder = coalesce(who, x.holder),
            solved_by = case when r.solved then who end, tutes_done = case when r.solved then x.tutes else x.tutes_done end,
            sheet = r.sheet, updated_at = now()
        where x.id = i.id;
      updated := updated + 1;
    end if;
    if r.solved then
      insert into public.student_issue_entries (issue_id, kind, author, author_name, at, from_sheet, waybill)
        values (i.id, 'solved', who, coalesce(nullif(btrim(r.person), ''), 'Excel sheet'), null, true, nullif(btrim(coalesce(r.waybill, '')), ''));
    end if;
  end loop;
  if added + updated > 0 then
    perform public.write_activity('student_issue.imported', 'student_issues', 'excel', null,
      format('Brought %s student issues in from the Excel sheet', added), jsonb_build_object('added', added, 'updated', updated));
  end if;
  return jsonb_build_object('added', added, 'updated', updated, 'same', same, 'renumbered', renumbered);
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Who can call what
-- -----------------------------------------------------------------------------
revoke all on function public.student_issue_next_ticket(integer) from public, anon, authenticated;
revoke all on function public.student_issue_before() from public, anon, authenticated;
revoke all on function public.student_issue_newest(uuid) from public, anon, authenticated;
revoke all on function public.student_issue_entry_after() from public, anon, authenticated;
revoke all on function public.student_issue_new(uuid, integer, text, text, text, text, text, uuid) from public, anon;
revoke all on function public.student_issue_set(uuid, text, text, text) from public, anon;
grant execute on function public.student_issue_new(uuid, integer, text, text, text, text, text, uuid) to authenticated;
grant execute on function public.student_issue_set(uuid, text, text, text) to authenticated;

notify pgrst, 'reload schema';
