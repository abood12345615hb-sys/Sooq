-- 0025 — إصلاحات الفحص الأمني (1 ديسمبر 2026)
-- SEC-001: رمز استلام الدفعات كان مقروءًا لكل المندوبين ولا حد لمحاولات إدخاله.
-- SEC-021: حاويتا delivery-proofs و return-photos بلا أي سياسات وصول.

drop policy if exists scoped on public.merchant_batches;
create policy scoped on public.merchant_batches for select to authenticated using (
  (select private.store_perm(store_id, 'orders'))
  or (select private.is_staff())
  or (select private.is_hub())
  or ((select private.is_courier()) and picked_up_by = (select auth.uid())));

alter table public.merchant_batches
  add column if not exists pickup_attempts  int not null default 0 check (pickup_attempts >= 0),
  add column if not exists pickup_locked_at timestamptz;

revoke select on public.merchant_batches from authenticated;
grant select (id, batch_no, store_id, location_id, status, closed_at, picked_up_at, picked_up_by,
              received_at, received_by, created_at, pickup_attempts, pickup_locked_at)
  on public.merchant_batches to authenticated;

create or replace function public.courier_pickup_batch(p_batch_no text, p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare b public.merchant_batches; r public.sub_orders; v_n int := 0; v_max int := 5;
begin
  if not (private.is_courier() or private.is_hub()) then raise exception 'لا تملك صلاحية' using errcode = '42501'; end if;
  select * into b from public.merchant_batches where batch_no = upper(trim(p_batch_no)) for update;
  if not found or b.status <> 'closed' then
    return jsonb_build_object('ok', false, 'message', 'الدفعة غير جاهزة للاستلام');
  end if;
  if b.pickup_locked_at is not null or b.pickup_attempts >= v_max then
    return jsonb_build_object('ok', false, 'message', 'الدفعة مقفلة بعد محاولات خاطئة؛ اطلب من التاجر توليد رمز جديد');
  end if;
  if coalesce(trim(p_code), '') <> coalesce(b.pickup_code, '') then
    update public.merchant_batches
       set pickup_attempts = pickup_attempts + 1,
           pickup_locked_at = case when pickup_attempts + 1 >= v_max then now() end
     where id = b.id;
    insert into public.audit_logs (actor_id, action, entity, entity_id, new_data)
    values (auth.uid(), 'pickup_code_failed', 'merchant_batches', b.id::text,
            jsonb_build_object('attempt', b.pickup_attempts + 1));
    if b.pickup_attempts + 1 >= v_max then
      perform private.notify_store(b.store_id, 'قُفلت دفعة ' || b.batch_no,
        'تجاوزت محاولات رمز الاستلام الحد. ولّد رمزًا جديدًا عند حضور المندوب.', '/merchant/batches');
    end if;
    return jsonb_build_object('ok', false, 'message', 'رمز الاستلام غير صحيح',
                              'remaining', greatest(v_max - b.pickup_attempts - 1, 0));
  end if;
  update public.merchant_batches
     set status = 'picked_up', picked_up_at = now(), picked_up_by = auth.uid(), pickup_code = null
   where id = b.id;
  for r in select * from public.sub_orders where batch_id = b.id and status = 'ready' for update loop
    perform private.apply_sub_status(r, 'handed_over', 'استلام الدفعة ' || b.batch_no);
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'batch_no', b.batch_no, 'subs', v_n);
end $$;

create or replace function public.merchant_reset_pickup_code(p_batch uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare b public.merchant_batches; v_code text := private.random_otp();
begin
  perform private.require_user();
  select * into b from public.merchant_batches where id = p_batch for update;
  if not found or not private.store_perm(b.store_id, 'orders') then raise exception 'الدفعة غير موجودة' using errcode = 'P0002'; end if;
  if b.status <> 'closed' then raise exception 'الدفعة ليست بانتظار الاستلام'; end if;
  update public.merchant_batches set pickup_code = v_code, pickup_attempts = 0, pickup_locked_at = null where id = p_batch;
  insert into public.audit_logs (actor_id, action, entity, entity_id) values (auth.uid(), 'pickup_code_reset', 'merchant_batches', p_batch::text);
  return jsonb_build_object('batch_no', b.batch_no, 'pickup_code', v_code);
end $$;
revoke all on function public.merchant_reset_pickup_code(uuid) from public, anon;
grant execute on function public.merchant_reset_pickup_code(uuid) to authenticated;

create or replace function public.merchant_batches_list(p_store uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.store_perm(p_store, 'orders') then raise exception 'لا تملك صلاحية' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', b.id, 'batch_no', b.batch_no, 'status', b.status, 'pickup_code', b.pickup_code,
      'pickup_locked', b.pickup_locked_at is not null, 'pickup_attempts', b.pickup_attempts,
      'created_at', b.created_at, 'closed_at', b.closed_at, 'picked_up_at', b.picked_up_at,
      'location', (select name from public.locations l where l.id = b.location_id),
      'subs', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'sub_no', s.sub_no, 'status', s.status,
                 'items', (select coalesce(jsonb_agg(jsonb_build_object('name', i.product_name, 'variant', i.variant_name,
                             'qty', i.qty, 'line_code', i.line_code)), '[]'::jsonb) from public.order_items i where i.sub_order_id = s.id))
               order by s.sub_no), '[]'::jsonb) from public.sub_orders s where s.batch_id = b.id))
    order by b.created_at desc) from (select * from public.merchant_batches where store_id = p_store order by created_at desc limit 60) b), '[]'::jsonb);
end $$;

create or replace function private.uuid_or_null(t text) returns uuid
language sql immutable set search_path = '' as $$
  select case when t ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then t::uuid end
$$;

create or replace function private.can_upload_delivery_proof(p_ref uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_ref is not null and (
    private.is_hub()
    or (private.has_role('operations') and private.mfa_ok())
    or (private.is_courier() and (
         exists (select 1 from public.orders o where o.id = p_ref and o.courier_id = auth.uid())
      or exists (select 1 from public.sub_orders s where s.id = p_ref and s.courier_id = auth.uid()))))
$$;

create or replace function private.can_read_delivery_proof(p_ref uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_ref is not null and (
    private.can_upload_delivery_proof(p_ref)
    or private.is_staff()
    or exists (select 1 from public.orders o where o.id = p_ref and o.user_id = auth.uid())
    or exists (select 1 from public.sub_orders s join public.orders o on o.id = s.order_id
               where s.id = p_ref and (o.user_id = auth.uid() or private.store_perm(s.store_id, 'orders'))))
$$;

create or replace function private.can_upload_return_photo(p_return uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_return is not null and exists (
    select 1 from public.returns r where r.id = p_return and r.user_id = auth.uid() and r.status = 'requested')
$$;

create or replace function private.can_read_return_photo(p_return uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_return is not null and exists (
    select 1 from public.returns r join public.sub_orders s on s.id = r.sub_order_id
    where r.id = p_return
      and (r.user_id = auth.uid() or private.store_perm(s.store_id, 'orders') or private.is_staff()))
$$;

revoke all on function private.uuid_or_null(text), private.can_upload_delivery_proof(uuid), private.can_read_delivery_proof(uuid),
  private.can_upload_return_photo(uuid), private.can_read_return_photo(uuid) from public, anon;
grant execute on function private.uuid_or_null(text), private.can_upload_delivery_proof(uuid), private.can_read_delivery_proof(uuid),
  private.can_upload_return_photo(uuid), private.can_read_return_photo(uuid) to authenticated;

drop policy if exists "delivery proofs upload" on storage.objects;
create policy "delivery proofs upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'delivery-proofs'
    and private.can_upload_delivery_proof(private.uuid_or_null((storage.foldername(name))[1])));
drop policy if exists "delivery proofs read" on storage.objects;
create policy "delivery proofs read" on storage.objects for select to authenticated
  using (bucket_id = 'delivery-proofs'
    and private.can_read_delivery_proof(private.uuid_or_null((storage.foldername(name))[1])));

drop policy if exists "return photos upload" on storage.objects;
create policy "return photos upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'return-photos'
    and private.can_upload_return_photo(private.uuid_or_null((storage.foldername(name))[1])));
drop policy if exists "return photos read" on storage.objects;
create policy "return photos read" on storage.objects for select to authenticated
  using (bucket_id = 'return-photos'
    and private.can_read_return_photo(private.uuid_or_null((storage.foldername(name))[1])));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('delivery-proofs', 'delivery-proofs', false, 5242880, array['image/jpeg','image/png']),
  ('return-photos',   'return-photos',   false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
