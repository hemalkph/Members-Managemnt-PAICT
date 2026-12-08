-- =============================================================================
-- Approve with a change. Safe to run twice.
--
-- * A reviewer may correct the quantity while approving, with a reason. The
--   member's own number is kept in claimed_quantity and the amount follows
--   (amount = quantity × unit_price).
-- * Any other admin change to someone's quantity is refused. Admins still edit
--   their own waiting work like members do.
-- * Moving the work back to waiting (or Undo) restores the member's number.
-- * The member's notification and the activity log name the change.
-- =============================================================================

alter table public.submissions
  add column if not exists claimed_quantity integer check (claimed_quantity between 1 and 100000);

-- Same as migration 048, plus the quantity rule.
create or replace function public.guard_submission_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  acting_user uuid := (select auth.uid());
  reviewing boolean;
begin
  -- SQL editor / service role (no auth.uid()) is trusted.
  if acting_user is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.claimed_quantity := null;
  end if;

  if public.is_admin() then
    -- A review is any status or comment change, or adding work that is not pending.
    reviewing := case
      when tg_op = 'INSERT' then new.status <> 'pending' or new.admin_comment is not null
      else new.status is distinct from old.status or new.admin_comment is distinct from old.admin_comment
    end;
    if reviewing then
      if not public.has_page('review', true) then
        raise exception 'You need edit access to Work review to review work' using errcode = '42501';
      end if;
      if new.user_id = acting_user and not public.is_main_admin() then
        raise exception 'You can''t review your own work. Ask another admin.' using errcode = '42501';
      end if;
    end if;
    -- Quantity: an admin changes someone's claim only while approving it, with a reason.
    -- Their own work they edit like any member while it waits.
    if tg_op = 'UPDATE' then
      if new.claimed_quantity is distinct from old.claimed_quantity then
        raise exception 'The claimed quantity is kept by the database' using errcode = '42501';
      end if;
      if new.quantity is distinct from old.quantity
         and not (new.user_id = acting_user and new.status = 'pending') then
        if new.quantity < 1 then
          raise exception 'Quantity must be more than 0' using errcode = '22023';
        end if;
        if not (old.status = 'pending' and new.status = 'approved'
                and nullif(trim(coalesce(new.admin_comment, '')), '') is not null) then
          raise exception 'Change the quantity only while approving, with a reason' using errcode = '42501';
        end if;
        new.claimed_quantity := coalesce(old.claimed_quantity, old.quantity);
      elsif new.status = 'pending' and old.status <> 'pending' and old.claimed_quantity is not null then
        -- Moved back to waiting (or Undo): the member's own number comes back.
        new.quantity := old.claimed_quantity;
        new.claimed_quantity := null;
      end if;
    end if;
    if tg_op = 'INSERT' then
      if new.status = 'pending' then
        new.reviewed_by := null;
        new.reviewed_at := null;
      else
        new.reviewed_by := acting_user;
        new.reviewed_at := now();
      end if;
    elsif new.status is distinct from old.status then
      if new.status = 'pending' then
        new.reviewed_by := null;
        new.reviewed_at := null;
      else
        new.reviewed_by := acting_user;
        new.reviewed_at := now();
      end if;
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.admin_comment := null;
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.resubmitted_at := null;
    return new;
  end if;

  -- UPDATE by a member
  if old.status = 'rejected' and new.status = 'pending' then
    -- Fixed and sent again: keep the admin's reason for the next reviewer.
    if new.admin_comment is distinct from old.admin_comment
       or new.claimed_quantity is distinct from old.claimed_quantity
       or new.user_id is distinct from old.user_id then
      raise exception 'Members cannot change review fields' using errcode = '42501';
    end if;
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.resubmitted_at := now();
    return new;
  end if;
  if old.status <> 'pending' then
    raise exception 'Only pending submissions can be edited' using errcode = '42501';
  end if;
  if new.status is distinct from old.status
     or new.admin_comment is distinct from old.admin_comment
     or new.reviewed_by is distinct from old.reviewed_by
     or new.reviewed_at is distinct from old.reviewed_at
     or new.resubmitted_at is distinct from old.resubmitted_at
     or new.claimed_quantity is distinct from old.claimed_quantity
     or new.user_id is distinct from old.user_id then
    raise exception 'Members cannot change review fields' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke execute on function public.guard_submission_changes() from public, anon, authenticated;

-- Same as migration 048, plus the change in the approval message.
create or replace function public.notify_submissions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  pending_count integer;
  member_name text;
  admin_row record;
  resent boolean := false;
begin
  if tg_op = 'UPDATE' then
    if new.status is not distinct from old.status then
      return null;
    end if;
    resent := actor is not distinct from new.user_id and old.status = 'rejected' and new.status = 'pending';
    if not resent then
      if actor is not distinct from new.user_id then
        return null;
      end if;
      perform public.notify(
        new.user_id,
        'submission.' || case new.status when 'pending' then 'reopened' else new.status::text end,
        case new.status
          when 'approved' then 'Your work was approved'
          when 'rejected' then 'Your work was not approved'
          else 'Your work is back in review'
        end,
        '"' || new.title || '"'
          || case when new.status = 'approved' and new.amount is not null and new.amount > 0
               then ' · ' || public.lkr(new.amount) else '' end
          || case when new.status = 'rejected' and new.admin_comment is not null
               then ' · ' || new.admin_comment else '' end
          || case when new.status = 'approved' and new.claimed_quantity is not null
               then ' · Approved with a change: ' || new.claimed_quantity || ' → ' || new.quantity
                    || coalesce(' · ' || nullif(trim(new.admin_comment), ''), '')
               else '' end,
        '/work?month=' || public.month_key(new.work_month)
      );
      return null;
    end if;
  end if;

  -- New work, or rejected work sent again
  select count(*) into pending_count from public.submissions where status = 'pending';
  member_name := coalesce(public.profile_name(new.user_id), 'A member');
  for admin_row in
    select id from public.profiles where is_admin and is_active and id is distinct from new.user_id
  loop
    update public.notifications
    set title = pending_count || ' submission' || case when pending_count = 1 then '' else 's' end || ' waiting for review',
        body = 'Latest: ' || member_name || ' – "' || new.title || '"' || case when resent then ' (fixed and sent again)' else '' end,
        created_at = now()
    where user_id = admin_row.id and kind = 'review.pending' and read_at is null;
    if not found then
      perform public.notify(
        admin_row.id, 'review.pending',
        pending_count || ' submission' || case when pending_count = 1 then '' else 's' end || ' waiting for review',
        'Latest: ' || member_name || ' – "' || new.title || '"' || case when resent then ' (fixed and sent again)' else '' end,
        '/admin/review?status=pending'
      );
    end if;
  end loop;
  return null;
end;
$$;

revoke execute on function public.notify_submissions() from public, anon, authenticated;

-- Same as migration 008, plus a log line for a changed quantity.
create or replace function public.audit_submissions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  role_name text;
  verb text;
begin
  if (select auth.uid()) is null then
    return null;
  end if;

  if tg_op = 'UPDATE' then
    if new.status is not distinct from old.status then
      return null;
    end if;
    select name into role_name from public.roles where id = new.role_id;
    verb := case new.status when 'approved' then 'Approved' when 'rejected' then 'Rejected' else 'Moved back to pending' end;
    perform public.write_activity(
      'submission.' || case new.status when 'pending' then 'reopened' else new.status::text end,
      'submission',
      new.id::text,
      new.user_id,
      verb || ' "' || new.title || '" (' || coalesce(role_name, 'role') || ', ' || public.month_name(new.work_month) || ')'
        || case when new.status = 'approved' and new.amount is not null then ' · ' || public.lkr(new.amount) else '' end,
      jsonb_build_object('from', old.status, 'to', new.status, 'comment', new.admin_comment,
                         'amount', new.amount, 'quantity', new.quantity, 'month', new.work_month)
    );
    if new.status = 'approved' and new.claimed_quantity is not null and new.quantity is distinct from old.quantity then
      perform public.write_activity(
        'submission.quantity_changed',
        'submission',
        new.id::text,
        new.user_id,
        'Changed "' || new.title || '" from ' || old.quantity || ' to ' || new.quantity || ' while approving',
        jsonb_build_object('submission_id', new.id, 'from', old.quantity, 'to', new.quantity, 'comment', new.admin_comment)
      );
    end if;
    return null;
  end if;

  -- DELETE: only log when someone deletes another member's work.
  if old.user_id is distinct from (select auth.uid()) then
    perform public.write_activity(
      'submission.deleted', 'submission', old.id::text, old.user_id,
      'Deleted "' || old.title || '" (' || public.month_name(old.work_month) || ', ' || old.status || ')',
      jsonb_build_object('status', old.status, 'quantity', old.quantity, 'month', old.work_month)
    );
  end if;
  return null;
end;
$$;

revoke execute on function public.audit_submissions() from public, anon, authenticated;
