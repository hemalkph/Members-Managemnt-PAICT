-- Tute stock: let editors upload cover photos
--
-- The upload rule from migration 72 read the folder from the booklet's own name instead of the
-- photo's path, so every upload was refused. Safe to run twice. If 72 is ever run again, run
-- this one after it.

drop policy if exists "tute-covers: editors add" on storage.objects;
create policy "tute-covers: editors add"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'tute-covers'
    and (select public.has_page('tutes', true))
    -- objects.name, not name: class_tutes has a name column too.
    and exists (select 1 from public.class_tutes t where t.id::text = (storage.foldername(objects.name))[1])
  );
