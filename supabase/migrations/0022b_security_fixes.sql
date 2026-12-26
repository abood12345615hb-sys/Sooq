-- 1) hide internal business columns of stores from anonymous visitors
revoke select on public.stores from anon;
grant select (id, store_no, name, slug, description, logo_url, cover_url, phone, city_id,
              prep_time_hours, rating_avg, rating_count, is_featured, status,
              created_at, updated_at, archived_at)
  on public.stores to anon;

-- 2) storage: update/delete require the same permission as upload
drop policy if exists "store updates product images" on storage.objects;
create policy "store updates product images" on storage.objects for update to authenticated
  using (bucket_id = 'product-images'
         and (storage.foldername(name))[1] in (select s::text from private.my_store_ids() s)
         and private.store_perm(((storage.foldername(name))[1])::uuid, 'products'))
  with check (bucket_id = 'product-images'
         and (storage.foldername(name))[1] in (select s::text from private.my_store_ids() s)
         and private.store_perm(((storage.foldername(name))[1])::uuid, 'products'));

drop policy if exists "store deletes product images" on storage.objects;
create policy "store deletes product images" on storage.objects for delete to authenticated
  using (bucket_id = 'product-images'
         and (storage.foldername(name))[1] in (select s::text from private.my_store_ids() s)
         and private.store_perm(((storage.foldername(name))[1])::uuid, 'products'));

drop policy if exists "manager updates store assets" on storage.objects;
create policy "manager updates store assets" on storage.objects for update to authenticated
  using (bucket_id = 'store-assets'
         and (storage.foldername(name))[1] in (select s::text from private.my_store_ids() s)
         and private.is_store_manager(((storage.foldername(name))[1])::uuid))
  with check (bucket_id = 'store-assets'
         and (storage.foldername(name))[1] in (select s::text from private.my_store_ids() s)
         and private.is_store_manager(((storage.foldername(name))[1])::uuid));
