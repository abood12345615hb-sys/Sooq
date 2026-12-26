-- 0037b — نسخ من القاعدة الحية لدوال عُدّلت عليها مباشرة ولم تكن محفوظة هنا (لا تغيّر شيئًا في الحية)
CREATE OR REPLACE FUNCTION private.erp_do_transfer(p_store uuid, p_op erp_ops)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p jsonb := p_op.payload; v_qty numeric := (p->>'qty')::numeric; v_offer uuid; v_lvl public.inventory_levels;
begin
  if not private.store_perm(p_store, 'inventory') then raise exception 'التحويل يتطلب صلاحية «المخزون»' using errcode = '42501'; end if;
  if v_qty is null or v_qty <= 0 or v_qty > 1000000 or v_qty <> trunc(v_qty) then raise exception 'كمية تحويل غير صالحة (عدد صحيح موجب)'; end if;
  select linked_offer_id into v_offer from public.erp_items where store_id = p_store and id = (p->>'item_id')::uuid;
  if v_offer is null then raise exception 'اربط الصنف بمنتج في المنصة أولًا'; end if;
  if not exists (select 1 from public.seller_offers where id = v_offer and store_id = p_store and status <> 'archived') then
    raise exception 'العرض المربوط غير متاح';
  end if;
  select * into v_lvl from public.inventory_levels where offer_id = v_offer for update;
  if p_op.type = 'transfer_out' then
    if v_lvl.offer_id is null then insert into public.inventory_levels (offer_id, qty_on_hand) values (v_offer, v_qty::int);
    else update public.inventory_levels set qty_on_hand = qty_on_hand + v_qty::int, updated_at = now() where offer_id = v_offer; end if;
    insert into public.inventory_movements (offer_id, delta_on_hand, reason, ref_id, actor_id, note)
    values (v_offer, v_qty::int, 'erp_transfer_in', p_op.id, p_op.actor_id, 'تحويل من مخزن المحل');
  else
    if v_lvl.offer_id is null or v_lvl.qty_available < v_qty then
      raise exception 'المتاح في المنصة (%) لا يكفي للإرجاع', coalesce(v_lvl.qty_available, 0);
    end if;
    update public.inventory_levels set qty_on_hand = qty_on_hand - v_qty::int, updated_at = now() where offer_id = v_offer;
    insert into public.inventory_movements (offer_id, delta_on_hand, reason, ref_id, actor_id, note)
    values (v_offer, -v_qty::int, 'erp_transfer_out', p_op.id, p_op.actor_id, 'إرجاع إلى مخزن المحل');
  end if;
end $function$;

CREATE OR REPLACE FUNCTION private.erp_on_delivered()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_row public.erp_ops;
begin
  if exists (select 1 from public.erp_store_settings where store_id = new.store_id and link_platform_sales)
     and private.erp_can_write(new.store_id) then
    insert into public.erp_ops (id, store_id, device_id, type, payload, client_ts)
    values (new.id, new.store_id, 'platform', 'platform_sale',
            jsonb_build_object('doc_id', new.id, 'total', greatest(coalesce(new.merchant_net, 0), 0), 'ref', 'طلب المنصة ' || new.sub_no), now())
    on conflict (id) do nothing returning * into v_row;
    if v_row.id is not null then perform private.erp_apply(new.store_id, v_row); end if;
  end if;
  return null;
exception when others then
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.erp_sync(p_store uuid, p_ops jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e jsonb; r jsonb := '[]'::jsonb; v_id uuid; v_row public.erp_ops; v_exist uuid; v_ts timestamptz;
begin
  perform private.require_user();
  if not private.store_perm(p_store, 'erp') then raise exception 'لا تملك صلاحية «محلي»' using errcode = '42501'; end if;
  if not private.erp_can_write(p_store) then raise exception 'ميزة «محلي» غير مفعّلة لمتجرك حاليًا' using errcode = '42501'; end if;
  if p_ops is null or jsonb_typeof(p_ops) <> 'array' or jsonb_array_length(p_ops) > 200 then raise exception 'دفعة غير صالحة (الحد 200 عملية)'; end if;
  for e in select * from jsonb_array_elements(p_ops) loop
    v_id := null;
    begin
      v_id := (e->>'id')::uuid;
      v_ts := (e->>'client_ts')::timestamptz;
      if (e->>'type') = 'platform_sale' then raise exception 'نوع عملية غير مسموح'; end if;
      select store_id into v_exist from public.erp_ops where id = v_id;
      if v_exist is not null then
        if v_exist <> p_store then raise exception 'معرّف عملية غير صالح'; end if;
        r := r || jsonb_build_object('id', v_id, 'status', 'duplicate');
        continue;
      end if;
      insert into public.erp_ops (id, store_id, device_id, type, payload, client_ts, skew, actor_id)
      values (v_id, p_store, left(coalesce(e->>'device_id','?'), 64), e->>'type', e->'payload', v_ts,
              abs(extract(epoch from (now() - v_ts))) > 86400, auth.uid())
      returning * into v_row;
      perform private.erp_apply(p_store, v_row);
      r := r || jsonb_build_object('id', v_id, 'status', 'applied');
    exception when others then
      if v_id is not null and exists (select 1 from public.erp_ops where id = v_id and store_id = p_store) then
        r := r || jsonb_build_object('id', v_id, 'status', 'duplicate');
      else
        r := r || jsonb_build_object('id', v_id, 'status', 'rejected', 'reason', sqlerrm);
      end if;
    end;
  end loop;
  return jsonb_build_object('results', r);
end $function$;

CREATE OR REPLACE FUNCTION public.admin_ops()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_sla int := (private.setting('merchant_sla_hours', '4'::jsonb))::text::int; v_today timestamptz := date_trunc('day', now() at time zone 'Asia/Aden') at time zone 'Asia/Aden';
begin
  if not private.is_staff() then raise exception 'لا تملك صلاحية' using errcode = '42501'; end if;
  return jsonb_build_object(
    'pending_payments', (select count(*) from public.orders where status = 'pending_payment' and payment_status = 'unpaid'),
    'sla_late', (select count(*) from public.sub_orders where status = 'pending_merchant' and updated_at < now() - make_interval(hours => v_sla)),
    'preparing', (select count(*) from public.sub_orders where status in ('accepted','preparing')),
    'ready', (select count(*) from public.sub_orders where status = 'ready'),
    'batches_waiting', (select count(*) from public.merchant_batches where status in ('closed','picked_up')),
    'at_hub', (select count(*) from public.orders o where o.fulfillment <> 'direct' and o.status in ('confirmed','in_progress','packed')
                and exists (select 1 from public.sub_orders s where s.order_id = o.id and s.status = 'at_hub')),
    'out_for_delivery', (select count(*) from public.sub_orders where status = 'in_transit'),
    'failed', (select count(*) from public.sub_orders where status = 'delivery_failed'),
    'returns', (select count(*) from public.returns where status in ('requested','approved','received')),
    'tickets', (select count(*) from public.support_tickets where status = 'open'),
    'questions', (select count(*) from public.product_questions where answer is null and status <> 'hidden' and created_at < now() - interval '24 hours'),
    'ads', (select count(*) from public.ad_campaigns where status = 'requested'),
    'outbox_failed', (select count(*) from public.message_outbox where status = 'failed' and created_at > now() - interval '3 days'),
    'gmv_today', (select coalesce(sum(grand_total), 0) from public.orders where created_at >= v_today and status not in ('cancelled','expired','pending_payment')),
    'orders_today', (select count(*) from public.orders where created_at >= v_today),
    'gmv_7d', (select coalesce(sum(grand_total), 0) from public.orders where created_at >= now() - interval '7 days' and status not in ('cancelled','expired','pending_payment')),
    'late_list', coalesce((select jsonb_agg(jsonb_build_object('id', so.id, 'sub_no', so.sub_no, 'store', s.name, 'phone', s.phone, 'since', so.updated_at) order by so.updated_at)
                 from (select * from public.sub_orders where status = 'pending_merchant' and updated_at < now() - make_interval(hours => v_sla) order by updated_at limit 20) so
                 join public.stores s on s.id = so.store_id), '[]'::jsonb),
    'failed_list', coalesce((select jsonb_agg(jsonb_build_object('id', so.id, 'sub_no', so.sub_no, 'reason', so.cancel_reason, 'since', so.updated_at))
                 from (select * from public.sub_orders where status = 'delivery_failed' order by updated_at limit 20) so), '[]'::jsonb));
end $function$;

