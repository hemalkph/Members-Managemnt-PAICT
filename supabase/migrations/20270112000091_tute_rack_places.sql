-- Tute shelf places: where each booklet stands in the store room, so the rack can be laid out like the real one.
--   * class_tutes.rack_shelf: the shelf's label, 1 to 20 characters (null = no place yet)
--   * class_tutes.rack_slot: the bay on that shelf, 1 to 999 (null = anywhere on the shelf)
--   * tute_set_place: sets or clears both (Tute stock editors only). class_tutes has only a read policy,
--     so writes go through this function, like tute_set_cover.
-- Safe to run twice: columns are added only if missing and the function is replaced.

alter table public.class_tutes
  add column if not exists rack_shelf text check (rack_shelf is null or char_length(trim(rack_shelf)) between 1 and 20),
  add column if not exists rack_slot int check (rack_slot is null or rack_slot between 1 and 999);

create or replace function public.tute_set_place(p_id uuid, p_shelf text default null, p_slot int default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean text := nullif(trim(coalesce(p_shelf, '')), '');
  t record;
begin
  if not public.has_page('tutes', true) then
    raise exception 'You are not allowed to change shelf places.' using errcode = '42501';
  end if;

  if clean is not null and char_length(clean) > 20 then
    raise exception 'Keep the shelf name to 20 characters.' using errcode = 'P0001';
  end if;
  if p_slot is not null and (clean is null or p_slot not between 1 and 999) then
    raise exception 'Bay must be a number from 1 to 999 on a named shelf.' using errcode = 'P0001';
  end if;

  select id, name into t from public.class_tutes where id = p_id for update;
  if t.id is null then
    raise exception 'Tute not found.' using errcode = 'P0001';
  end if;

  update public.class_tutes set rack_shelf = clean, rack_slot = p_slot where id = p_id;

  perform public.write_activity('tute.place_changed', 'class_tute', p_id::text, null,
    case when clean is null then 'Cleared the shelf place for "' || t.name || '"'
         else 'Put "' || t.name || '" on shelf ' || clean || coalesce(', bay ' || p_slot, '') end,
    jsonb_build_object('shelf', clean, 'slot', p_slot));
end;
$$;
revoke all on function public.tute_set_place(uuid, text, int) from public, anon, authenticated;
grant execute on function public.tute_set_place(uuid, text, int) to authenticated;
