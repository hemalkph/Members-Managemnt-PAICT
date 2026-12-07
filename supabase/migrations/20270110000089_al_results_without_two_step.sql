-- =============================================================================
-- A/L Results opens without the two-step login code, for members only.
-- Safe to run more than once.
--
--   * has_page() still needs an aal2 session for every page, except that a
--     member (not an admin) given "al_results" can use it from an aal1 session,
--     as long as that member has not turned two-step on. A member with two-step
--     on still enters the code first, the same as the app.
--   * Admins and main admins still need the code for A/L Results too.
--   * Every A/L Results policy and function already checks has_page('al_results'),
--     so nothing else changes.
-- =============================================================================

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
             p_page = 'al_results'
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
