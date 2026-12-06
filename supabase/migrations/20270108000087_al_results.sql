-- =============================================================================
-- National G.C.E. A/L Results Collection & Verification System ("al_results").
-- Safe to run more than once.
--
--   * New page "al_results" (A/L Results), assignable to members with two-step login.
--   * al_campaigns            One campaign per A/L exam year (e.g. 2026 A/L), with a
--                             random public_token for the shareable student form.
--   * al_students             Deduplicated unique students imported from the LMS
--                             Students export (Results.xlsx / .csv), with team
--                             assignment, follow-up status, and structured DoE
--                             A/L result fields (ICT grade, stream, subjects,
--                             Z-score, district rank, island rank, etc.).
--   * al_result_submissions   Public self-submissions from /al-results/[token],
--                             auto-matched when possible and queued for team review.
--
-- Public routes never read student tables directly: anon may only call
-- al_public_campaign_info(token) and al_public_submit(token, payload).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Page access: add "al_results" as a member-assignable page
-- -----------------------------------------------------------------------------
create or replace function public.has_page(p_page text, p_edit boolean default false)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when coalesce((select auth.jwt() ->> 'aal'), '') <> 'aal2' then false
      when p.is_admin and p.is_main_admin then true
      when p.is_admin then
        case coalesce(p.page_access ->> p_page, 'edit')
          when 'edit' then true
          when 'view' then not p_edit
          else false
        end
      when p_page = any (array['papers', 'tasks', 'classes', 'notices', 'student_results', 'students', 'fee_reminders', 'tutes', 'post', 'class_ops', 'al_results']) then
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

-- -----------------------------------------------------------------------------
-- 2. Tables
-- -----------------------------------------------------------------------------
create table if not exists public.al_campaigns (
  id                uuid primary key default gen_random_uuid(),
  exam_year         integer not null unique check (exam_year between 2020 and 2040),
  title             text not null check (char_length(trim(title)) between 2 and 120),
  public_token      uuid not null unique default gen_random_uuid(),
  public_form_open  boolean not null default true,
  source_file_name  text not null default '' check (char_length(source_file_name) <= 200),
  imported_at       timestamptz,
  imported_by       uuid references public.profiles (id) on delete set null,
  raw_row_count     integer not null default 0 check (raw_row_count >= 0),
  duplicates_merged integer not null default 0 check (duplicates_merged >= 0),
  created_by        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table if not exists public.al_students (
  id                    uuid primary key default gen_random_uuid(),
  campaign_id           uuid not null references public.al_campaigns (id) on delete cascade,
  student_key           text not null check (char_length(trim(student_key)) between 2 and 220),
  full_name             text not null check (char_length(trim(full_name)) between 1 and 180),
  email                 text not null default '' check (char_length(email) <= 200),
  alternate_emails      text[] not null default '{}',
  nic                   text not null default '' check (char_length(nic) <= 40),
  nic_status            text not null default 'missing'
                          check (nic_status in ('valid', 'parent_nic', 'invalid', 'missing')),
  alternate_nics        text[] not null default '{}',
  mobile                text not null default '' check (char_length(mobile) <= 40),
  mobile_norm           text check (mobile_norm is null or mobile_norm ~ '^[0-9]{9,15}$'),
  whatsapp              text not null default '' check (char_length(whatsapp) <= 40),
  whatsapp_norm         text check (whatsapp_norm is null or whatsapp_norm ~ '^[0-9]{9,15}$'),
  date_of_birth         date,
  gender                text not null default '' check (char_length(gender) <= 30),
  district              text not null default '' check (char_length(district) <= 80),
  school                text not null default '' check (char_length(school) <= 200),
  institute             text not null default '' check (char_length(institute) <= 100),
  address               text not null default '' check (char_length(address) <= 500),
  lms_student_index     text not null default '' check (char_length(lms_student_index) <= 40),
  joined_date           text not null default '' check (char_length(joined_date) <= 40),
  shy_bucket            text not null default 'unknown'
                          check (shy_bucket in ('1st', '2nd', '3rd', 'older', 'early', 'unknown')),
  birth_year            integer check (birth_year is null or birth_year between 1940 and 2020),
  enrollments           integer not null default 0 check (enrollments >= 0),
  live_sessions         integer not null default 0 check (live_sessions >= 0),
  recordings_watched    integer not null default 0 check (recordings_watched >= 0),
  study_hours           integer not null default 0 check (study_hours >= 0),
  papers_written        integer not null default 0 check (papers_written >= 0),
  merged_count          integer not null default 1 check (merged_count >= 1),
  source_exam_year      text not null default '' check (char_length(source_exam_year) <= 40),

  -- Assignment & follow-up workflow
  assigned_to           uuid references public.profiles (id) on delete set null,
  assigned_at           timestamptz,
  check_status          text not null default 'pending'
                          check (check_status in (
                            'pending', 'in_progress', 'found', 'not_found',
                            'need_index', 'called', 'no_answer', 'wrong_number', 'skipped'
                          )),
  followup_notes        text not null default '' check (char_length(followup_notes) <= 2000),
  last_contacted_at     timestamptz,

  -- Structured DoE A/L Results
  result_source         text check (result_source is null or result_source in ('doenets_paste', 'manual', 'student_submission', 'whatsapp_reply')),
  exam_index_number     text not null default '' check (char_length(exam_index_number) <= 30),
  doe_name              text not null default '' check (char_length(doe_name) <= 180),
  stream                text not null default '' check (char_length(stream) <= 80),
  ict_grade             text not null default ''
                          check (ict_grade in ('', 'A', 'B', 'C', 'S', 'F', 'AB', 'W', 'X')),
  subjects              jsonb not null default '[]'::jsonb check (jsonb_typeof(subjects) = 'array'),
  general_english_grade text not null default ''
                          check (general_english_grade in ('', 'A', 'B', 'C', 'S', 'F', 'AB', 'W', 'X')),
  common_general_test   text not null default '' check (char_length(common_general_test) <= 20),
  z_score               numeric(7, 4) check (z_score is null or z_score between -5.0000 and 5.0000),
  district_rank         integer check (district_rank is null or district_rank between 1 and 500000),
  island_rank           integer check (island_rank is null or island_rank between 1 and 500000),
  result_summary        text not null default '' check (char_length(result_summary) <= 120),
  raw_result_paste      text not null default '' check (char_length(raw_result_paste) <= 6000),
  result_verified       boolean not null default false,
  checked_by            uuid references public.profiles (id) on delete set null,
  checked_at            timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),

  unique (campaign_id, student_key)
);

create index if not exists al_students_campaign_assign_idx
  on public.al_students (campaign_id, assigned_to, check_status);
create index if not exists al_students_campaign_ict_idx
  on public.al_students (campaign_id, ict_grade) where ict_grade <> '';
create index if not exists al_students_campaign_nic_idx
  on public.al_students (campaign_id, nic) where nic <> '';
create index if not exists al_students_campaign_wa_idx
  on public.al_students (campaign_id, whatsapp_norm) where whatsapp_norm is not null;
create index if not exists al_students_campaign_mob_idx
  on public.al_students (campaign_id, mobile_norm) where mobile_norm is not null;

create table if not exists public.al_result_submissions (
  id                    uuid primary key default gen_random_uuid(),
  campaign_id           uuid not null references public.al_campaigns (id) on delete cascade,
  matched_student_id    uuid references public.al_students (id) on delete set null,
  status                text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  student_name          text not null check (char_length(trim(student_name)) between 2 and 180),
  nic                   text not null default '' check (char_length(nic) <= 40),
  phone                 text not null default '' check (char_length(phone) <= 40),
  phone_norm            text check (phone_norm is null or phone_norm ~ '^[0-9]{9,15}$'),
  email                 text not null default '' check (char_length(email) <= 200),
  school                text not null default '' check (char_length(school) <= 200),
  district              text not null default '' check (char_length(district) <= 80),
  exam_index_number     text not null default '' check (char_length(exam_index_number) <= 30),
  stream                text not null default '' check (char_length(stream) <= 80),
  ict_grade             text not null default ''
                          check (ict_grade in ('', 'A', 'B', 'C', 'S', 'F', 'AB', 'W', 'X')),
  subjects              jsonb not null default '[]'::jsonb check (jsonb_typeof(subjects) = 'array'),
  general_english_grade text not null default ''
                          check (general_english_grade in ('', 'A', 'B', 'C', 'S', 'F', 'AB', 'W', 'X')),
  common_general_test   text not null default '' check (char_length(common_general_test) <= 20),
  z_score               numeric(7, 4) check (z_score is null or z_score between -5.0000 and 5.0000),
  district_rank         integer check (district_rank is null or district_rank between 1 and 500000),
  island_rank           integer check (island_rank is null or island_rank between 1 and 500000),
  result_summary        text not null default '' check (char_length(result_summary) <= 120),
  raw_result_paste      text not null default '' check (char_length(raw_result_paste) <= 6000),
  student_message       text not null default '' check (char_length(student_message) <= 1000),
  reviewed_by           uuid references public.profiles (id) on delete set null,
  reviewed_at           timestamptz,
  review_note           text not null default '' check (char_length(review_note) <= 500),
  created_at            timestamptz not null default now()
);

create index if not exists al_result_submissions_campaign_status_idx
  on public.al_result_submissions (campaign_id, status, created_at desc);

-- Added after the first paste, so a re-run brings older copies up to date.
--   whatsapp_message  the campaign's editable "send us your results" message ('' = built-in text)
--   messaged_at       when a member last opened that WhatsApp message for the student
--   consent_at        when the student agreed that PA ICT may keep their result
--   last_import_id    which import last touched the row (replace mode removes the rest)
--   consent           the student ticked the consent box on the public form
alter table public.al_campaigns
  add column if not exists whatsapp_message text not null default '' check (char_length(whatsapp_message) <= 2000);
alter table public.al_students add column if not exists messaged_at timestamptz;
alter table public.al_students add column if not exists consent_at timestamptz;
alter table public.al_students add column if not exists last_import_id uuid;
alter table public.al_result_submissions add column if not exists consent boolean not null default false;

-- 'whatsapp_reply': the student sent their result as a reply to the WhatsApp message.
alter table public.al_students drop constraint if exists al_students_result_source_check;
alter table public.al_students add constraint al_students_result_source_check
  check (result_source is null or result_source in ('doenets_paste', 'manual', 'student_submission', 'whatsapp_reply'));

create index if not exists al_result_submissions_campaign_phone_idx
  on public.al_result_submissions (campaign_id, phone_norm, created_at desc) where phone_norm is not null;

-- -----------------------------------------------------------------------------
-- 3. Row Level Security
-- -----------------------------------------------------------------------------
alter table public.al_campaigns          enable row level security;
alter table public.al_students           enable row level security;
alter table public.al_result_submissions enable row level security;

revoke all on table public.al_campaigns, public.al_students, public.al_result_submissions
  from public, anon, authenticated;
grant select, insert, update, delete on table public.al_campaigns, public.al_students, public.al_result_submissions
  to authenticated;

-- Campaigns
drop policy if exists "al_campaigns: page read" on public.al_campaigns;
create policy "al_campaigns: page read" on public.al_campaigns
  for select to authenticated using ((select public.has_page('al_results')));

drop policy if exists "al_campaigns: page write" on public.al_campaigns;
create policy "al_campaigns: page write" on public.al_campaigns
  for all to authenticated
  using ((select public.has_page('al_results', true)))
  with check ((select public.has_page('al_results', true)));

-- Students
drop policy if exists "al_students: page read" on public.al_students;
create policy "al_students: page read" on public.al_students
  for select to authenticated using ((select public.has_page('al_results')));

drop policy if exists "al_students: page write" on public.al_students;
create policy "al_students: page write" on public.al_students
  for all to authenticated
  using ((select public.has_page('al_results', true)))
  with check ((select public.has_page('al_results', true)));

-- Submissions
drop policy if exists "al_result_submissions: page read" on public.al_result_submissions;
create policy "al_result_submissions: page read" on public.al_result_submissions
  for select to authenticated using ((select public.has_page('al_results')));

drop policy if exists "al_result_submissions: page write" on public.al_result_submissions;
create policy "al_result_submissions: page write" on public.al_result_submissions
  for all to authenticated
  using ((select public.has_page('al_results', true)))
  with check ((select public.has_page('al_results', true)));

-- -----------------------------------------------------------------------------
-- 4. Helper: active team members who can be assigned A/L results checking
-- -----------------------------------------------------------------------------
-- True when this person can edit A/L Results, so students assigned to them can be worked on.
create or replace function public.al_can_check(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select p.is_active and (
      (p.is_admin and p.is_main_admin)
      or (p.is_admin and coalesce(p.page_access ->> 'al_results', 'edit') = 'edit')
      or (not p.is_admin and p.page_access ->> 'al_results' = 'edit')
    )
    from public.profiles p
    where p.id = p_user
  ), false);
$$;

revoke execute on function public.al_can_check(uuid) from public, anon, authenticated;

create or replace function public.al_results_team()
returns table (
  id        uuid,
  full_name text,
  is_admin  boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.full_name, p.is_admin
  from public.profiles p
  where public.has_page('al_results')
    and public.al_can_check(p.id)
  order by p.full_name asc;
$$;

revoke execute on function public.al_results_team() from public, anon;
grant execute on function public.al_results_team() to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Import deduplicated students (upsert preserves collected results & notes)
-- -----------------------------------------------------------------------------
-- The first version had no p_import_id; drop it so only one version exists.
drop function if exists public.al_campaign_import(uuid, text, integer, integer, jsonb, text, boolean);

-- Every batch of one import passes the same p_import_id. Replace mode removes old
-- students only at the last batch, and only ones nobody has worked on yet, so a
-- failed or half-finished import never deletes collected results.
create or replace function public.al_campaign_import(
  p_campaign_id       uuid,
  p_file_name         text,
  p_raw_count         integer,
  p_duplicates_merged integer,
  p_rows              jsonb,
  p_mode              text default 'upsert',
  p_finalize          boolean default true,
  p_import_id         uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  r jsonb;
  v_key text;
  v_name text;
  v_nic text;
  v_nic_status text;
  v_mob_norm text;
  v_wa_norm text;
  v_dob date;
  v_shy text;
  v_by integer;
  v_alt_emails text[];
  v_alt_nics text[];
  v_old_id uuid;
  saved integer := 0;
  removed integer := 0;
begin
  if not public.has_page('al_results', true) then
    raise exception 'You are not allowed to import A/L students.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.al_campaigns where id = p_campaign_id) then
    raise exception 'Campaign not found.' using errcode = 'P0001';
  end if;
  if p_mode not in ('upsert', 'replace') then
    raise exception 'Invalid import mode.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 10000 then
    raise exception 'Import between 0 and 10,000 rows per batch.' using errcode = 'P0001';
  end if;

  if p_import_id is null then
    raise exception 'Missing import id. Refresh the page and import again.' using errcode = 'P0001';
  end if;

  for r in select value from jsonb_array_elements(p_rows) loop
    v_key := left(trim(coalesce(r ->> 'student_key', '')), 220);
    v_name := left(trim(coalesce(r ->> 'full_name', '')), 180);
    continue when char_length(v_key) < 2 or char_length(v_name) < 1;

    v_nic := left(upper(trim(coalesce(r ->> 'nic', ''))), 40);
    v_nic_status := coalesce(r ->> 'nic_status', 'missing');
    if v_nic_status not in ('valid', 'parent_nic', 'invalid', 'missing') then
      v_nic_status := 'missing';
    end if;

    v_mob_norm := nullif(trim(coalesce(r ->> 'mobile_norm', '')), '');
    if v_mob_norm is not null and v_mob_norm !~ '^[0-9]{9,15}$' then
      v_mob_norm := null;
    end if;

    v_wa_norm := nullif(trim(coalesce(r ->> 'whatsapp_norm', '')), '');
    if v_wa_norm is not null and v_wa_norm !~ '^[0-9]{9,15}$' then
      v_wa_norm := null;
    end if;

    begin
      v_dob := nullif(trim(coalesce(r ->> 'date_of_birth', '')), '')::date;
    exception when others then
      v_dob := null;
    end;

    v_shy := coalesce(r ->> 'shy_bucket', 'unknown');
    if v_shy not in ('1st', '2nd', '3rd', 'older', 'early', 'unknown') then
      v_shy := 'unknown';
    end if;

    begin
      v_by := nullif(trim(coalesce(r ->> 'birth_year', '')), '')::integer;
      if v_by is not null and (v_by < 1940 or v_by > 2020) then
        v_by := null;
      end if;
    exception when others then
      v_by := null;
    end;

    select coalesce(array_agg(distinct left(trim(x), 200)), '{}')
    into v_alt_emails
    from jsonb_array_elements_text(coalesce(r -> 'alternate_emails', '[]'::jsonb)) as x
    where trim(x) <> '';

    select coalesce(array_agg(distinct left(upper(trim(x)), 40)), '{}')
    into v_alt_nics
    from jsonb_array_elements_text(coalesce(r -> 'alternate_nics', '[]'::jsonb)) as x
    where trim(x) <> '';

    -- A student first imported without a valid NIC was keyed by phone. When a later
    -- file brings their NIC the key changes, so move the old row to the new key
    -- instead of creating a second copy of the same student.
    if v_nic_status = 'valid'
       and not exists (select 1 from public.al_students where campaign_id = p_campaign_id and student_key = v_key) then
      select s.id into v_old_id
      from public.al_students s
      where s.campaign_id = p_campaign_id
        and s.student_key not like 'nic:%'
        and s.last_import_id is distinct from p_import_id
        and (s.nic = v_nic or v_nic = any (s.alternate_nics))
      order by (s.nic = v_nic) desc, s.created_at
      limit 1;
      if v_old_id is not null then
        update public.al_students set student_key = v_key where id = v_old_id;
      end if;
      v_old_id := null;
    end if;

    insert into public.al_students as s (
      campaign_id, student_key, full_name, email, alternate_emails,
      nic, nic_status, alternate_nics,
      mobile, mobile_norm, whatsapp, whatsapp_norm,
      date_of_birth, gender, district, school, institute, address,
      lms_student_index, joined_date, shy_bucket, birth_year,
      enrollments, live_sessions, recordings_watched, study_hours, papers_written,
      merged_count, source_exam_year, last_import_id, updated_at
    ) values (
      p_campaign_id, v_key, v_name,
      left(lower(trim(coalesce(r ->> 'email', ''))), 200),
      v_alt_emails,
      v_nic, v_nic_status, v_alt_nics,
      left(trim(coalesce(r ->> 'mobile', '')), 40),
      v_mob_norm,
      left(trim(coalesce(r ->> 'whatsapp', '')), 40),
      v_wa_norm,
      v_dob,
      left(trim(coalesce(r ->> 'gender', '')), 30),
      left(trim(coalesce(r ->> 'district', '')), 80),
      left(trim(coalesce(r ->> 'school', '')), 200),
      left(trim(coalesce(r ->> 'institute', '')), 100),
      left(trim(coalesce(r ->> 'address', '')), 500),
      left(trim(coalesce(r ->> 'lms_student_index', '')), 40),
      left(trim(coalesce(r ->> 'joined_date', '')), 40),
      v_shy, v_by,
      greatest(0, coalesce((r ->> 'enrollments')::integer, 0)),
      greatest(0, coalesce((r ->> 'live_sessions')::integer, 0)),
      greatest(0, coalesce((r ->> 'recordings_watched')::integer, 0)),
      greatest(0, coalesce((r ->> 'study_hours')::integer, 0)),
      greatest(0, coalesce((r ->> 'papers_written')::integer, 0)),
      greatest(1, coalesce((r ->> 'merged_count')::integer, 1)),
      left(trim(coalesce(r ->> 'source_exam_year', '')), 40),
      p_import_id,
      now()
    )
    on conflict (campaign_id, student_key) do update set
      full_name          = excluded.full_name,
      email              = case when excluded.email <> '' then excluded.email else s.email end,
      alternate_emails   = (select coalesce(array_agg(distinct x), '{}') from unnest(s.alternate_emails || excluded.alternate_emails) as x where x <> ''),
      nic                = case
                             when s.nic_status = 'valid' and excluded.nic_status <> 'valid' then s.nic
                             when excluded.nic <> '' then excluded.nic
                             else s.nic
                           end,
      nic_status         = case
                             when s.nic_status = 'valid' and excluded.nic_status <> 'valid' then s.nic_status
                             when excluded.nic <> '' then excluded.nic_status
                             else s.nic_status
                           end,
      alternate_nics     = (select coalesce(array_agg(distinct x), '{}') from unnest(s.alternate_nics || excluded.alternate_nics) as x where x <> ''),
      mobile             = case when excluded.mobile <> '' then excluded.mobile else s.mobile end,
      mobile_norm        = coalesce(excluded.mobile_norm, s.mobile_norm),
      whatsapp           = case when excluded.whatsapp <> '' then excluded.whatsapp else s.whatsapp end,
      whatsapp_norm      = coalesce(excluded.whatsapp_norm, s.whatsapp_norm),
      date_of_birth      = coalesce(excluded.date_of_birth, s.date_of_birth),
      gender             = case when excluded.gender <> '' then excluded.gender else s.gender end,
      district           = case when excluded.district <> '' then excluded.district else s.district end,
      school             = case when excluded.school <> '' then excluded.school else s.school end,
      institute          = case when excluded.institute <> '' then excluded.institute else s.institute end,
      address            = case when excluded.address <> '' then excluded.address else s.address end,
      lms_student_index  = case when excluded.lms_student_index <> '' then excluded.lms_student_index else s.lms_student_index end,
      joined_date        = case when excluded.joined_date <> '' then excluded.joined_date else s.joined_date end,
      shy_bucket         = case when excluded.shy_bucket <> 'unknown' then excluded.shy_bucket else s.shy_bucket end,
      birth_year         = coalesce(excluded.birth_year, s.birth_year),
      enrollments        = greatest(s.enrollments, excluded.enrollments),
      live_sessions      = greatest(s.live_sessions, excluded.live_sessions),
      recordings_watched = greatest(s.recordings_watched, excluded.recordings_watched),
      study_hours        = greatest(s.study_hours, excluded.study_hours),
      papers_written     = greatest(s.papers_written, excluded.papers_written),
      merged_count       = greatest(s.merged_count, excluded.merged_count),
      source_exam_year   = case when excluded.source_exam_year <> '' then excluded.source_exam_year else s.source_exam_year end,
      last_import_id     = excluded.last_import_id,
      updated_at         = now();

    saved := saved + 1;
  end loop;

  if p_finalize and p_mode = 'replace' then
    delete from public.al_students s
    where s.campaign_id = p_campaign_id
      and s.last_import_id is distinct from p_import_id
      and s.assigned_to is null
      and s.check_status = 'pending'
      and s.result_source is null
      and s.messaged_at is null
      and s.followup_notes = '';
    get diagnostics removed = row_count;
  end if;

  if p_finalize then
    perform public.write_activity('al_results.import', 'al_results', p_campaign_id::text, null,
      'Imported A/L students from ' || coalesce(nullif(trim(p_file_name), ''), 'a file'),
      jsonb_build_object('mode', p_mode, 'raw_rows', p_raw_count, 'removed', removed));
  end if;

  if p_finalize then
    update public.al_campaigns
    set source_file_name  = left(coalesce(trim(p_file_name), ''), 200),
        imported_at       = now(),
        imported_by       = actor,
        raw_row_count     = greatest(0, coalesce(p_raw_count, 0)),
        duplicates_merged = greatest(0, coalesce(p_duplicates_merged, 0)),
        updated_at        = now()
    where id = p_campaign_id;
  end if;

  return saved;
end;
$$;

revoke execute on function public.al_campaign_import(uuid, text, integer, integer, jsonb, text, boolean, uuid) from public, anon;
grant execute on function public.al_campaign_import(uuid, text, integer, integer, jsonb, text, boolean, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Team Assignment, Atomic Claim-Next & Round-Robin Auto-Distribute
-- -----------------------------------------------------------------------------
create or replace function public.al_students_assign(
  p_campaign_id uuid,
  p_student_ids uuid[],
  p_assignee    uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_count integer;
begin
  if not public.has_page('al_results', true) then
    raise exception 'You are not allowed to assign students.' using errcode = '42501';
  end if;
  if p_assignee is not null and not public.al_can_check(p_assignee) then
    raise exception 'That member cannot check A/L results. Give them edit access to A/L Results first.' using errcode = 'P0001';
  end if;

  update public.al_students
  set assigned_to = p_assignee,
      assigned_at = case when p_assignee is null then null else now() end,
      updated_at  = now()
  where campaign_id = p_campaign_id
    and id = any (coalesce(p_student_ids, '{}'));

  get diagnostics updated_count = row_count;
  return updated_count;
end;
$$;

revoke execute on function public.al_students_assign(uuid, uuid[], uuid) from public, anon;
grant execute on function public.al_students_assign(uuid, uuid[], uuid) to authenticated;

create or replace function public.al_students_auto_distribute(
  p_campaign_id     uuid,
  p_member_ids      uuid[],
  p_preset          text default 'quality',
  p_only_unassigned boolean default true,
  p_only_valid_nic  boolean default false
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  members uuid[];
  m_count integer;
  assigned_total integer;
begin
  if not public.has_page('al_results', true) then
    raise exception 'You are not allowed to distribute students.' using errcode = '42501';
  end if;

  select array_agg(distinct p.id order by p.id)
  into members
  from public.profiles p
  where p.id = any (coalesce(p_member_ids, '{}'))
    and public.al_can_check(p.id);

  m_count := coalesce(array_length(members, 1), 0);
  if m_count = 0 then
    raise exception 'Select at least one member who can edit A/L Results.' using errcode = 'P0001';
  end if;

  with eligible as (
    select
      s.id,
      row_number() over (
        order by
          (s.nic_status = 'valid') desc,
          s.enrollments desc,
          s.live_sessions desc,
          s.recordings_watched desc,
          s.full_name asc
      ) as rn
    from public.al_students s
    where s.campaign_id = p_campaign_id
      and s.check_status = 'pending'
      and (not p_only_unassigned or s.assigned_to is null)
      and (not p_only_valid_nic or s.nic_status = 'valid')
      and (
        p_preset = 'all'
        or (p_preset = 'enrolled' and s.enrollments > 0)
        or (p_preset = 'strict' and s.enrollments > 0 and s.live_sessions > 0)
        or (p_preset = 'quality' and s.enrollments > 0 and (s.live_sessions + s.recordings_watched + s.study_hours) > 0)
      )
  )
  update public.al_students s
  set assigned_to = members[((e.rn - 1) % m_count) + 1],
      assigned_at = now(),
      updated_at  = now()
  from eligible e
  where s.id = e.id;

  get diagnostics assigned_total = row_count;
  if assigned_total > 0 then
    perform public.write_activity('al_results.distribute', 'al_results', p_campaign_id::text, null,
      'Shared ' || assigned_total || ' A/L students between ' || m_count || ' members',
      jsonb_build_object('preset', p_preset, 'members', m_count));
  end if;
  return assigned_total;
end;
$$;

revoke execute on function public.al_students_auto_distribute(uuid, uuid[], text, boolean, boolean) from public, anon;
grant execute on function public.al_students_auto_distribute(uuid, uuid[], text, boolean, boolean) to authenticated;

create or replace function public.al_student_claim_next(
  p_campaign_id uuid,
  p_preset      text default 'quality'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  picked uuid;
begin
  if not public.has_page('al_results', true) then
    raise exception 'You are not allowed to claim students.' using errcode = '42501';
  end if;

  -- First a student this member claimed and didn't finish, then one already
  -- assigned to them, then an unassigned one.
  select s.id
  into picked
  from public.al_students s
  where s.campaign_id = p_campaign_id
    and (
      (s.check_status = 'in_progress' and s.assigned_to = actor)
      or (
        s.check_status = 'pending'
        and (s.assigned_to = actor or s.assigned_to is null)
        and (
          p_preset = 'all'
          or (p_preset = 'enrolled' and s.enrollments > 0)
          or (p_preset = 'strict' and s.enrollments > 0 and s.live_sessions > 0)
          or (p_preset = 'quality' and s.enrollments > 0 and (s.live_sessions + s.recordings_watched + s.study_hours) > 0)
        )
      )
    )
  order by
    (s.check_status = 'in_progress') desc,
    -- coalesce: "assigned_to = actor" is null for unassigned rows, and desc sorts nulls first.
    coalesce(s.assigned_to = actor, false) desc,
    (s.nic_status = 'valid') desc,
    s.enrollments desc,
    s.live_sessions desc,
    s.recordings_watched desc,
    s.full_name asc
  limit 1
  for update skip locked;

  if picked is null then
    return null;
  end if;

  update public.al_students
  set assigned_to = actor,
      assigned_at = coalesce(assigned_at, now()),
      check_status = 'in_progress',
      updated_at = now()
  where id = picked;

  return picked;
end;
$$;

revoke execute on function public.al_student_claim_next(uuid, text) from public, anon;
grant execute on function public.al_student_claim_next(uuid, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 7. Public Student Self-Submission Portal (/al-results/[token])
-- -----------------------------------------------------------------------------
create or replace function public.al_public_campaign_info(p_token uuid)
returns table (
  id               uuid,
  exam_year        integer,
  title            text,
  public_form_open boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.exam_year, c.title, c.public_form_open
  from public.al_campaigns c
  where c.public_token = p_token;
$$;

revoke execute on function public.al_public_campaign_info(uuid) from public;
grant execute on function public.al_public_campaign_info(uuid) to anon, authenticated;

create or replace function public.al_public_submit(
  p_token   uuid,
  p_payload jsonb
)
returns table (
  submission_id uuid,
  matched       boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_campaign public.al_campaigns;
  v_name text;
  v_nic text;
  v_phone text;
  v_phone_norm text;
  v_email text;
  v_school text;
  v_district text;
  v_index text;
  v_stream text;
  v_ict text;
  v_subjects jsonb;
  v_eng text;
  v_cgt text;
  v_z numeric(7, 4);
  v_dr integer;
  v_ir integer;
  v_summary text;
  v_raw text;
  v_msg text;
  v_matched uuid;
  v_sub_id uuid;
begin
  select * into v_campaign from public.al_campaigns where public_token = p_token;
  if v_campaign.id is null then
    raise exception 'Invalid submission link.' using errcode = 'P0001';
  end if;
  if not v_campaign.public_form_open then
    raise exception 'Result submissions are currently closed for this batch.' using errcode = 'P0001';
  end if;
  if coalesce(p_payload ->> 'consent', '') <> 'true' then
    raise exception 'Please tick the box to agree that PA ICT may keep your result.' using errcode = 'P0001';
  end if;
  -- The link is shared on WhatsApp, so cap how fast anyone can fill the review queue.
  if (select count(*) from public.al_result_submissions
      where campaign_id = v_campaign.id and created_at > now() - interval '10 minutes') >= 200 then
    raise exception 'Too many results are being sent right now. Please try again in a few minutes.' using errcode = 'P0001';
  end if;

  v_name := left(trim(coalesce(p_payload ->> 'student_name', '')), 180);
  if char_length(v_name) < 2 then
    raise exception 'Please enter your full name.' using errcode = 'P0001';
  end if;

  v_nic := left(upper(regexp_replace(coalesce(p_payload ->> 'nic', ''), '\s+', '', 'g')), 40);
  v_phone := left(trim(coalesce(p_payload ->> 'phone', '')), 40);
  v_phone_norm := nullif(trim(coalesce(p_payload ->> 'phone_norm', '')), '');
  if v_phone_norm is not null and v_phone_norm !~ '^[0-9]{9,15}$' then
    v_phone_norm := null;
  end if;
  v_email := left(lower(trim(coalesce(p_payload ->> 'email', ''))), 200);
  v_school := left(trim(coalesce(p_payload ->> 'school', '')), 200);
  v_district := left(trim(coalesce(p_payload ->> 'district', '')), 80);
  v_index := left(trim(coalesce(p_payload ->> 'exam_index_number', '')), 30);
  v_stream := left(trim(coalesce(p_payload ->> 'stream', '')), 80);
  v_ict := upper(trim(coalesce(p_payload ->> 'ict_grade', '')));
  if v_ict not in ('', 'A', 'B', 'C', 'S', 'F', 'AB', 'W', 'X') then
    v_ict := '';
  end if;

  v_subjects := coalesce(p_payload -> 'subjects', '[]'::jsonb);
  if jsonb_typeof(v_subjects) <> 'array' or jsonb_array_length(v_subjects) > 10 then
    v_subjects := '[]'::jsonb;
  end if;
  -- Keep only {name, grade} text so nothing large or odd is stored.
  select coalesce(jsonb_agg(jsonb_build_object(
           'name', left(trim(coalesce(e ->> 'name', '')), 100),
           'grade', left(upper(trim(coalesce(e ->> 'grade', ''))), 2))), '[]'::jsonb)
  into v_subjects
  from jsonb_array_elements(v_subjects) as e
  where jsonb_typeof(e) = 'object';

  v_eng := upper(trim(coalesce(p_payload ->> 'general_english_grade', '')));
  if v_eng not in ('', 'A', 'B', 'C', 'S', 'F', 'AB', 'W', 'X') then
    v_eng := '';
  end if;
  v_cgt := left(trim(coalesce(p_payload ->> 'common_general_test', '')), 20);

  begin
    v_z := nullif(trim(coalesce(p_payload ->> 'z_score', '')), '')::numeric(7, 4);
    if v_z is not null and (v_z < -5 or v_z > 5) then
      v_z := null;
    end if;
  exception when others then
    v_z := null;
  end;

  begin
    v_dr := nullif(trim(coalesce(p_payload ->> 'district_rank', '')), '')::integer;
    if v_dr is not null and (v_dr < 1 or v_dr > 500000) then
      v_dr := null;
    end if;
  exception when others then
    v_dr := null;
  end;

  begin
    v_ir := nullif(trim(coalesce(p_payload ->> 'island_rank', '')), '')::integer;
    if v_ir is not null and (v_ir < 1 or v_ir > 500000) then
      v_ir := null;
    end if;
  exception when others then
    v_ir := null;
  end;

  v_summary := left(trim(coalesce(p_payload ->> 'result_summary', '')), 120);
  v_raw := left(trim(coalesce(p_payload ->> 'raw_result_paste', '')), 6000);
  v_msg := left(trim(coalesce(p_payload ->> 'student_message', '')), 1000);

  if v_phone_norm is not null and (select count(*) from public.al_result_submissions
      where campaign_id = v_campaign.id and phone_norm = v_phone_norm
        and created_at > now() - interval '1 day') >= 3 then
    raise exception 'You already sent your result from this number. The team will check it soon.' using errcode = 'P0001';
  end if;

  -- Try auto-matching an existing LMS student in this campaign (never leaks info back).
  if v_nic <> '' then
    select s.id into v_matched
    from public.al_students s
    where s.campaign_id = v_campaign.id
      and (s.nic = v_nic or v_nic = any (s.alternate_nics))
    order by s.enrollments desc, s.recordings_watched desc
    limit 1;
  end if;

  if v_matched is null and v_phone_norm is not null then
    select s.id into v_matched
    from public.al_students s
    where s.campaign_id = v_campaign.id
      and (s.whatsapp_norm = v_phone_norm or s.mobile_norm = v_phone_norm)
    order by s.enrollments desc, s.recordings_watched desc
    limit 1;
  end if;

  if v_matched is null and v_email <> '' then
    select s.id into v_matched
    from public.al_students s
    where s.campaign_id = v_campaign.id
      and (s.email = v_email or v_email = any (s.alternate_emails))
    order by s.enrollments desc, s.recordings_watched desc
    limit 1;
  end if;

  insert into public.al_result_submissions (
    campaign_id, matched_student_id, student_name, nic, phone, phone_norm, email,
    school, district, exam_index_number, stream, ict_grade, subjects,
    general_english_grade, common_general_test, z_score, district_rank, island_rank,
    result_summary, raw_result_paste, student_message, consent
  ) values (
    v_campaign.id, v_matched, v_name, v_nic, v_phone, v_phone_norm, v_email,
    v_school, v_district, v_index, v_stream, v_ict, v_subjects,
    v_eng, v_cgt, v_z, v_dr, v_ir,
    v_summary, v_raw, v_msg, true
  )
  returning id into v_sub_id;

  return query select v_sub_id, (v_matched is not null);
end;
$$;

revoke execute on function public.al_public_submit(uuid, jsonb) from public;
grant execute on function public.al_public_submit(uuid, jsonb) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 8. Submission Review (Approve onto Student or Reject)
-- -----------------------------------------------------------------------------
create or replace function public.al_submission_approve(
  p_submission_id       uuid,
  p_target_student_id   uuid default null,
  p_create_if_unmatched boolean default false,
  p_note                text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  sub public.al_result_submissions;
  v_student_id uuid;
  v_key text;
  v_checked boolean;
begin
  if not public.has_page('al_results', true) then
    raise exception 'You are not allowed to review submissions.' using errcode = '42501';
  end if;

  select * into sub from public.al_result_submissions where id = p_submission_id;
  if sub.id is null then
    raise exception 'Submission not found.' using errcode = 'P0001';
  end if;
  if sub.status <> 'pending' then
    raise exception 'This submission was already reviewed.' using errcode = 'P0001';
  end if;

  v_student_id := coalesce(p_target_student_id, sub.matched_student_id);

  if v_student_id is not null then
    if not exists (select 1 from public.al_students where id = v_student_id and campaign_id = sub.campaign_id) then
      raise exception 'Target student does not belong to this campaign.' using errcode = 'P0001';
    end if;

    -- A result already checked on doenets.lk is official; the student's own copy doesn't replace it.
    select (result_source = 'doenets_paste' and check_status = 'found') into v_checked
    from public.al_students where id = v_student_id;
  end if;

  if v_student_id is not null and v_checked then
    update public.al_students
    set consent_at = case when sub.consent then coalesce(consent_at, sub.created_at) else consent_at end,
        updated_at = now()
    where id = v_student_id;
  elsif v_student_id is not null then
    update public.al_students
    set nic                   = case when nic_status <> 'valid' and sub.nic <> '' then sub.nic else nic end,
        nic_status            = case when nic_status <> 'valid' and sub.nic ~ '^([0-9]{12}|[0-9]{9}[VX])$' then 'valid' else nic_status end,
        district              = case when district = '' and sub.district <> '' then sub.district else district end,
        school                = case when school = '' and sub.school <> '' then sub.school else school end,
        check_status          = 'found',
        result_source         = 'student_submission',
        exam_index_number     = case when sub.exam_index_number <> '' then sub.exam_index_number else exam_index_number end,
        doe_name              = case when doe_name = '' then sub.student_name else doe_name end,
        stream                = case when sub.stream <> '' then sub.stream else stream end,
        ict_grade             = case when sub.ict_grade <> '' then sub.ict_grade else ict_grade end,
        subjects              = case when jsonb_array_length(sub.subjects) > 0 then sub.subjects else subjects end,
        general_english_grade = case when sub.general_english_grade <> '' then sub.general_english_grade else general_english_grade end,
        common_general_test   = case when sub.common_general_test <> '' then sub.common_general_test else common_general_test end,
        z_score               = coalesce(sub.z_score, z_score),
        district_rank         = coalesce(sub.district_rank, district_rank),
        island_rank           = coalesce(sub.island_rank, island_rank),
        result_summary        = case when sub.result_summary <> '' then sub.result_summary else result_summary end,
        raw_result_paste      = case when sub.raw_result_paste <> '' then sub.raw_result_paste else raw_result_paste end,
        result_verified       = true,
        consent_at            = case when sub.consent then coalesce(consent_at, sub.created_at) else consent_at end,
        checked_by            = actor,
        checked_at            = now(),
        updated_at            = now()
    where id = v_student_id;
  elsif p_create_if_unmatched then
    v_key := 'sub:' || sub.id::text;
    insert into public.al_students (
      campaign_id, student_key, full_name, email,
      nic, nic_status, mobile, mobile_norm, whatsapp, whatsapp_norm,
      district, school, institute,
      check_status, result_source, exam_index_number, doe_name,
      stream, ict_grade, subjects, general_english_grade, common_general_test,
      z_score, district_rank, island_rank, result_summary, raw_result_paste,
      result_verified, checked_by, checked_at, consent_at
    ) values (
      sub.campaign_id, v_key, sub.student_name, sub.email,
      sub.nic,
      case when sub.nic ~ '^([0-9]{12}|[0-9]{9}[VX])$' then 'valid' when sub.nic = '' then 'missing' else 'invalid' end,
      sub.phone, sub.phone_norm, sub.phone, sub.phone_norm,
      sub.district, sub.school, 'Self-submitted',
      'found', 'student_submission', sub.exam_index_number, sub.student_name,
      sub.stream, sub.ict_grade, sub.subjects, sub.general_english_grade, sub.common_general_test,
      sub.z_score, sub.district_rank, sub.island_rank, sub.result_summary, sub.raw_result_paste,
      true, actor, now(), case when sub.consent then sub.created_at end
    )
    returning id into v_student_id;
  else
    raise exception 'Select a matching student or choose "Add as new student".' using errcode = 'P0001';
  end if;

  update public.al_result_submissions
  set status             = 'approved',
      matched_student_id = v_student_id,
      reviewed_by        = actor,
      reviewed_at        = now(),
      review_note        = left(coalesce(trim(p_note), ''), 500)
  where id = sub.id;

  perform public.write_activity('al_results.approve', 'al_results', sub.id::text, null,
    'Approved the A/L result sent by ' || sub.student_name, jsonb_build_object('student_id', v_student_id));

  return v_student_id;
end;
$$;

revoke execute on function public.al_submission_approve(uuid, uuid, boolean, text) from public, anon;
grant execute on function public.al_submission_approve(uuid, uuid, boolean, text) to authenticated;

create or replace function public.al_submission_reject(
  p_submission_id uuid,
  p_note          text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_page('al_results', true) then
    raise exception 'You are not allowed to review submissions.' using errcode = '42501';
  end if;

  update public.al_result_submissions
  set status      = 'rejected',
      reviewed_by = (select auth.uid()),
      reviewed_at = now(),
      review_note = left(coalesce(trim(p_note), ''), 500)
  where id = p_submission_id
    and status = 'pending';

  if not found then
    raise exception 'Submission not found or already reviewed.' using errcode = 'P0001';
  end if;

  perform public.write_activity('al_results.reject', 'al_results', p_submission_id::text, null,
    'Rejected an A/L result submission', '{}'::jsonb);
end;
$$;

revoke execute on function public.al_submission_reject(uuid, text) from public, anon;
grant execute on function public.al_submission_reject(uuid, text) to authenticated;

-- Tell the API about the new columns and functions right away.
notify pgrst, 'reload schema';
