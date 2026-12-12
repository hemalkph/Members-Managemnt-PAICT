-- Copy bank details for WhatsApp: the Payments page copies a member's full bank details
-- (or every unpaid member's) as text to paste to whoever makes the transfers. Like the
-- payroll CSV, each copy is written to the activity log. This adds 'payroll.bank_copied'
-- to log_event; everything else in the function is unchanged. Safe to run twice.

create or replace function public.log_event(
  p_action text,
  p_target uuid default null,
  p_details jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  target uuid := p_target;
  target_label text;
  summary text;
begin
  if actor is null or not exists (select 1 from public.profiles where id = actor and is_active) then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  target_label := coalesce(public.profile_name(target), 'a member');

  case p_action
    when 'member.created' then
      if not public.is_admin() then raise exception 'Not allowed' using errcode = '42501'; end if;
      summary := 'Added ' || target_label || ' as a member';
    when 'member.password_reset' then
      if not public.is_admin() then raise exception 'Not allowed' using errcode = '42501'; end if;
      summary := 'Reset the password of ' || target_label;
    when 'two_step.reset' then
      if not public.is_main_admin() then raise exception 'Not allowed' using errcode = '42501'; end if;
      summary := 'Turned off two-step login for ' || target_label;
    when 'payroll.exported' then
      if not public.is_main_admin() then raise exception 'Not allowed' using errcode = '42501'; end if;
      target := null;
      summary := 'Downloaded the payroll CSV (with bank details) for ' || coalesce(p_details ->> 'month_label', 'a month');
    when 'payroll.bank_copied' then
      if not public.is_main_admin() then raise exception 'Not allowed' using errcode = '42501'; end if;
      summary := 'Copied the bank details of '
        || case when target is null then coalesce(p_details ->> 'members', 'several') || ' members' else target_label end
        || ' for ' || coalesce(p_details ->> 'month_label', 'a month');
    when 'two_step.enabled' then
      target := actor;
      summary := 'Turned on two-step login';
    when 'two_step.disabled' then
      target := actor;
      summary := 'Turned off two-step login';
    else
      raise exception 'Unknown activity' using errcode = '22023';
  end case;

  perform public.write_activity(p_action, split_part(p_action, '.', 1), target::text, target, summary, p_details);
end;
$$;

revoke execute on function public.log_event(text, uuid, jsonb) from public, anon;
grant execute on function public.log_event(text, uuid, jsonb) to authenticated;
