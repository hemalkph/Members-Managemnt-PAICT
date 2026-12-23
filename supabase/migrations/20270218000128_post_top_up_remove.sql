-- =============================================================================
-- Remove an empty top-up. Safe to run more than once. Run after 20270217000127.
--
-- While a top-up is open the Speed Post page shows it instead of the month's released round, and
-- there was no way back from opening one by mistake. This closes it as 'discarded' (a state the
-- table already had); nothing is deleted. A top-up with students, or a main draft, is refused.
-- =============================================================================

create or replace function public.post_top_up_remove(p_draft uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Checks access and that the draft is open, and holds it so no list lands meanwhile.
  d public.post_drafts := public.post_draft_lock(p_draft);
begin
  if d.kind <> 'top_up' then
    raise exception 'Only a top-up can be removed.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.post_draft_rows where draft_id = d.id and removed_at is null) then
    raise exception 'This top-up has students in it, so it can''t be removed.' using errcode = 'P0001';
  end if;
  update public.post_drafts set state = 'discarded', updated_at = now() where id = d.id;
  perform public.write_activity('post.top_up_removed', 'post_draft', d.id::text, null,
    'Removed the empty ' || to_char(d.month, 'FMMonth YYYY') || ' Speed Post top-up', '{}'::jsonb);
end;
$$;

revoke all on function public.post_top_up_remove(uuid) from public, anon;
grant execute on function public.post_top_up_remove(uuid) to authenticated;
