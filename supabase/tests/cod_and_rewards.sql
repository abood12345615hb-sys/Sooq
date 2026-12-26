-- على نسخة محلية فقط: طلب كامل ثم تراجع
\set ON_ERROR_STOP on
-- ===== اختبار ذاتي: ينفّذ طلبًا كاملًا ثم يتراجع عنه؛ أي فشل يلغي الترحيل كله =====
do $$
declare u uuid; ad uuid; g smallint; o1 uuid; o2 uuid; s1 uuid; s2 uuid; r jsonb; ord uuid; sb record; it uuid; n int; x numeric; ok boolean; c_other int; msg text;
begin
  begin
    select a.user_id, a.id into u, ad from public.addresses a where a.archived_at is null limit 1;
    if u is null then raise exception using errcode = 'ZZ001'; end if;
    select so.id, so.store_id into o1, s1 from public.seller_offers so join public.stores s on s.id = so.store_id join public.inventory_levels il on il.offer_id = so.id
      join public.product_variants pv on pv.id = so.variant_id join public.products p on p.id = pv.product_id where so.status = 'active' and s.status = 'active' and p.status = 'active' and il.qty_available > 5 limit 1;
    select so.id, so.store_id into o2, s2 from public.seller_offers so join public.stores s on s.id = so.store_id join public.inventory_levels il on il.offer_id = so.id
      join public.product_variants pv on pv.id = so.variant_id join public.products p on p.id = pv.product_id where so.status = 'active' and s.status = 'active' and p.status = 'active' and il.qty_available > 5 and so.store_id <> s1 limit 1;
    perform set_config('request.jwt.claims', jsonb_build_object('sub', u, 'role', 'authenticated')::text, true);
    update public.profiles set cod_blocked = false where id = u;
    delete from public.merchant_discounts where store_id in (s1, s2);
    update public.seller_offers set price = 4000, compare_at_price = null where id = o1; update public.seller_offers set price = 1500, compare_at_price = null where id = o2;
    update public.stores set commission_rate = 10 where id in (s1, s2);
    update public.app_settings set value = '0' where key in ('public_free_shipping_min');
    update public.app_settings set value = '10000' where key = 'cod_max_amount';
    update public.app_settings set value = '1000' where key = 'public_default_shipping'; update public.shipping_rates set fee = 1000;
    delete from public.cart_items where cart_id in (select id from public.carts where user_id = u);
    insert into public.coupons (code, issuer, store_id, type, value, min_cart_value, per_user_limit, starts_at, is_active) values ('TESTST10', 'store', s1, 'fixed', 1000, 0, 5, now() - interval '1 hour', true);
    perform public.cart_add(o1, 2); perform public.cart_add(o2, 1);
    -- خارج أمانة العاصمة
    update public.addresses set city_id = (select id from public.cities where governorate_id = 3 limit 1) where id = ad;
    r := public.get_cart(null, ad, 'delivery', 0);
    if (r->'cod'->>'ok')::boolean or r->'cod'->>'reason' not like '%أمانة العاصمة%' then raise exception 'فشل: منطقة الدفع %', r->'cod'; end if;
    begin perform public.place_order(ad, null, null, gen_random_uuid(), 'cod', 'delivery'); ok := true; exception when others then ok := false; msg := sqlerrm; end;
    if ok or msg not like '%أمانة العاصمة%' then raise exception 'فشل: قُبل الدفع عند الاستلام خارج الأمانة (%)', msg; end if;
    -- داخلها: 8000+1500+توصيل
    update public.addresses set city_id = (select id from public.cities where governorate_id = 1 limit 1) where id = ad;
    r := public.get_cart(null, ad, 'delivery', 0);
    if (r->'cod'->>'ok')::boolean is distinct from ((r->'totals'->>'grand_total')::numeric <= 10000) then raise exception 'فشل: حد المبلغ %', r->'totals'; end if;
    update public.app_settings set value = to_jsonb((r->'totals'->>'grand_total')::numeric) where key = 'cod_max_amount';
    if not (public.get_cart(null, ad, 'delivery', 0)->'cod'->>'ok')::boolean then raise exception 'فشل: المبلغ المساوي للحد يجب أن يُقبل'; end if;
    update public.app_settings set value = to_jsonb((r->'totals'->>'grand_total')::numeric - 1) where key = 'cod_max_amount';
    if (public.get_cart(null, ad, 'delivery', 0)->'cod'->>'ok')::boolean then raise exception 'فشل: تجاوز الحد قُبل'; end if;
    update public.app_settings set value = '100000' where key = 'cod_max_amount';
    r := public.place_order(ad, 'TESTST10', null, gen_random_uuid(), 'cod', 'delivery'); ord := (r->>'order_id')::uuid;
    select * into sb from public.sub_orders where order_id = ord and store_id = s1;
    if sb.subtotal <> 8000 or sb.store_coupon_discount <> 1000 or sb.commission_amount <> 800 or sb.merchant_net <> 6200 then raise exception 'فشل: العمولة % الصافي %', sb.commission_amount, sb.merchant_net; end if;
    update public.sub_orders set status = 'delivered', delivered_at = now() where order_id = ord;
    update public.orders set status = 'delivered' where id = ord;
    if exists (select 1 from public.points_transactions where ref_id = ord and kind = 'purchase') then raise exception 'فشل: مُنحت نقاط شراء'; end if;
    r := public.order_review_info(ord);
    if jsonb_array_length(r->'items') <> 2 then raise exception 'فشل: قائمة التقييم %', r; end if;
    r := public.submit_order_reviews(ord, (select jsonb_agg(jsonb_build_object('item', e->>'id', 'rating', 5)) from jsonb_array_elements(r->'items') e));
    if (r->>'points')::int <> 95 or (r->>'pending')::int <> 95 then raise exception 'فشل: النقاط %', r; end if;
    r := public.submit_order_reviews(ord, (select jsonb_agg(jsonb_build_object('item', id, 'rating', 4)) from public.order_items where order_id = ord));
    if (r->>'points')::int <> 0 then raise exception 'فشل: تكرار النقاط %', r; end if;
    if private.release_review_rewards() <> 0 then raise exception 'فشل: مُنحت قبل انتهاء المهلة'; end if;
    -- مرتجع قطعة من منتج المتجر الأول قبل انتهاء المهلة
    select i.id into it from public.order_items i join public.sub_orders q on q.id = i.sub_order_id where i.order_id = ord and q.store_id = s1;
    insert into public.returns (order_item_id, sub_order_id, user_id, qty, reason, status) values (it, sb.id, u, 1, 'اختبار', 'refunded');
    x := private.return_net((select id from public.returns where order_item_id = it));
    if x <> 3100 then raise exception 'فشل: صافي المرتجع %', x; end if;
    update public.review_rewards set available_at = now() - interval '1 minute' where order_id = ord;
    if private.release_review_rewards() <> 2 or private.release_review_rewards() <> 0 then raise exception 'فشل: الإفراج'; end if;
    if (select sum(amount) from public.points_transactions where user_id = u and kind = 'review' and ref_id in (select review_id from public.review_rewards where order_id = ord)) <> 55 then raise exception 'فشل: النقاط النهائية'; end if;
    if (select amount from public.store_charges where id = (select charge_id from public.review_rewards where order_item_id = it)) <> 40 then raise exception 'فشل: تكلفة المتجر الأول'; end if;
    if (select count(*) from public.review_rewards w join public.store_charges c on c.id = w.charge_id where w.order_id = ord and c.store_id = w.store_id) <> 2 then raise exception 'فشل: التكلفة على متجر آخر'; end if;
    raise exception using errcode = 'ZZ001';
  exception when sqlstate 'ZZ001' then null; end;
end $$;
\echo 'نجح سيناريو الدفع عند الاستلام ومكافآت التقييم'
