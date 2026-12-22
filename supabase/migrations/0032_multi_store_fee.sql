-- 0032: رسوم إضافية عند الطلب من عدة متاجر
-- متجر واحد = رسوم التوصيل الرسمية فقط. عدة متاجر = الرسوم الرسمية + رسوم إضافية تحددها الإدارة.
-- مبنية على النسخة الحيّة من compute_cart و place_order.
insert into public.app_settings (key, value) values
  ('public_multi_store_fee', '0'), ('public_multi_store_fee_mode', '"order"')
on conflict (key) do nothing;

alter table public.orders add column if not exists multi_store_fee numeric(14,2) not null default 0 check (multi_store_fee >= 0);
comment on column public.orders.multi_store_fee is 'رسوم تعدد المتاجر، وهي مشمولة ضمن shipping_total';

CREATE OR REPLACE FUNCTION private.compute_cart(p_user uuid, p_coupon text, p_gov smallint, p_mode text DEFAULT 'direct'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_coupon public.coupons; v_coupon_ok boolean := false; v_coupon_msg text;
  v_elig numeric := 0; v_cdisc numeric := 0;
  v_fee numeric; v_eta_min int := 2; v_eta_max int := 5;
  v_free_min numeric := (private.setting('public_free_shipping_min', '0'::jsonb))::text::numeric;
  v_code text := upper(nullif(trim(p_coupon), ''));
  v_used int; v_result jsonb;
  -- الرسوم الإضافية عند الطلب من أكثر من متجر (تحددها الإدارة)
  v_extra_fee numeric := greatest((private.setting('public_multi_store_fee', '0'::jsonb))::text::numeric, 0);
  v_extra_mode text := private.setting('public_multi_store_fee_mode', '"order"'::jsonb) #>> '{}';
begin
  select fee, eta_days_min, eta_days_max into v_fee, v_eta_min, v_eta_max
  from public.shipping_rates where governorate_id = p_gov;
  if v_fee is null then
    v_fee := (private.setting('public_default_shipping', '1500'::jsonb))::text::numeric;
    v_eta_min := coalesce(v_eta_min, 2); v_eta_max := coalesce(v_eta_max, 5);
  end if;
  if p_mode = 'pickup' then v_fee := (private.setting('public_pickup_fee', '0'::jsonb))::text::numeric; end if;

  if v_code is not null then
    select * into v_coupon from public.coupons where code = v_code;
    if v_coupon.id is null or not v_coupon.is_active or v_coupon.starts_at > now()
       or (v_coupon.ends_at is not null and v_coupon.ends_at <= now())
       or (v_coupon.assigned_user_id is not null and v_coupon.assigned_user_id <> p_user) then
      v_coupon_msg := 'الكوبون غير صالح أو منتهي';
    elsif v_coupon.usage_limit is not null and v_coupon.used_count >= v_coupon.usage_limit then
      v_coupon_msg := 'تم استنفاد هذا الكوبون';
    else
      select count(*) into v_used from public.coupon_redemptions
      where coupon_id = v_coupon.id and user_id = p_user and not reverted;
      if v_used >= v_coupon.per_user_limit then v_coupon_msg := 'استخدمت هذا الكوبون من قبل';
      else v_coupon_ok := true; end if;
    end if;
  end if;

  if v_coupon_ok then
    select coalesce(sum((l.unit_price - l.unit_discount) * l.qty), 0) into v_elig
    from private.cart_lines(p_user) l
    where l.ok and (v_coupon.issuer = 'platform' or l.store_id = v_coupon.store_id);
    if v_elig <= 0 then v_coupon_ok := false; v_coupon_msg := 'الكوبون لا ينطبق على منتجات سلتك';
    elsif v_elig < v_coupon.min_cart_value then
      v_coupon_ok := false; v_coupon_msg := 'الحد الأدنى للسلة لاستخدام الكوبون ' || v_coupon.min_cart_value;
    else
      v_cdisc := case when v_coupon.type = 'percent' then round(v_elig * v_coupon.value / 100, 2) else least(v_coupon.value, v_elig) end;
      if v_coupon.max_discount is not null then v_cdisc := least(v_cdisc, v_coupon.max_discount); end if;
      v_coupon_msg := 'تم تطبيق الكوبون';
    end if;
  end if;

  with lines as (
    select l.*, (l.unit_price - l.unit_discount) * l.qty as line_total,
           (v_coupon_ok and l.ok and (v_coupon.issuer = 'platform' or l.store_id = v_coupon.store_id)) as eligible,
           row_number() over (order by l.store_name, l.offer_id) as rn
    from private.cart_lines(p_user) l
  ), shares as (
    select lines.*, case when eligible then round(v_cdisc * line_total / v_elig, 2) else 0 end as share0 from lines
  ), fixed as (
    select shares.*,
      share0 + case when eligible and rn = (select max(rn) from shares where eligible)
                    then v_cdisc - (select coalesce(sum(share0),0) from shares) else 0 end as coupon_share
    from shares
  ), stores as (
    select store_id, store_name, store_slug, commission_rate,
           sum(line_total) filter (where ok) as subtotal, sum(coupon_share) filter (where ok) as coupon_disc,
           count(*) as item_count, bool_or(ok) as any_ok
    from fixed group by store_id, store_name, store_slug, commission_rate
  ), ranked as (
    select s.*, row_number() over (order by s.any_ok desc, s.store_name) as srn,
           sum(coalesce(s.subtotal,0)) over () as all_subtotal,
           count(*) filter (where s.any_ok) over () as nstores
    from stores s
  ), feed as (
    -- رسوم التوصيل الرسمية تُحتسب مرة واحدة للطلب كله، وتُضاف الرسوم الإضافية فقط عند تعدد المتاجر.
    -- الشحن المجاني يعفي من الاثنين، والاستلام من نقطة لا تُضاف إليه رسوم تعدد المتاجر.
    select r.*,
      case when r.srn = 1 and r.any_ok and not r.is_free then v_fee else 0 end as base_fee,
      case when r.srn = 1 and r.any_ok and not r.is_free and p_mode <> 'pickup' and r.nstores > 1
           then v_extra_fee * case when v_extra_mode = 'per_store' then r.nstores - 1 else 1 end else 0 end as extra_fee
    from (select ranked.*, (v_free_min > 0 and all_subtotal >= v_free_min and p_mode <> 'pickup') as is_free from ranked) r
  ), stores2 as (
    select s.*,
      s.base_fee + s.extra_fee as shipping,
      case when v_coupon_ok and v_coupon.issuer = 'store' then coalesce(s.coupon_disc,0) else 0 end as store_coupon,
      case when v_coupon_ok and v_coupon.issuer = 'platform' then coalesce(s.coupon_disc,0) else 0 end as platform_coupon
    from feed s
  ), stores3 as (
    select s.*, round((coalesce(s.subtotal,0) - s.store_coupon) * s.commission_rate / 100, 2) as commission from stores2 s
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'offer_id', f.offer_id, 'product_id', f.product_id, 'name', f.product_name, 'slug', f.product_slug,
        'variant', f.variant_name, 'image', f.image, 'store_id', f.store_id, 'store_name', f.store_name,
        'store_slug', f.store_slug, 'qty', f.qty, 'unit_price', f.unit_price, 'unit_discount', f.unit_discount,
        'unit_final', f.unit_price - f.unit_discount, 'line_total', f.line_total, 'coupon_share', f.coupon_share,
        'available', least(f.available, 99), 'ok', f.ok, 'issue', f.issue) order by f.rn) from fixed f), '[]'::jsonb),
    'stores', coalesce((select jsonb_agg(jsonb_build_object(
        'store_id', s.store_id, 'name', s.store_name, 'slug', s.store_slug,
        'subtotal', coalesce(s.subtotal,0), 'store_coupon', s.store_coupon, 'platform_coupon', s.platform_coupon,
        'shipping', s.shipping, 'total', coalesce(s.subtotal,0) - s.store_coupon - s.platform_coupon + s.shipping,
        'commission_rate', s.commission_rate, 'commission', s.commission,
        'merchant_net', coalesce(s.subtotal,0) - s.store_coupon - s.commission,
        'eta_min', v_eta_min, 'eta_max', v_eta_max, 'item_count', s.item_count, 'any_ok', s.any_ok)
        order by s.srn) from stores3 s), '[]'::jsonb),
    'totals', jsonb_build_object(
        'original_subtotal', (select coalesce(sum(unit_price * qty) filter (where ok), 0) from fixed),
        'merchant_discount', (select coalesce(sum(unit_discount * qty) filter (where ok), 0) from fixed),
        'subtotal', (select coalesce(sum(line_total) filter (where ok), 0) from fixed),
        'coupon_discount', v_cdisc,
        'points_discount', 0,
        'shipping', (select coalesce(sum(shipping), 0) from stores3),
        'delivery_fee', (select coalesce(sum(base_fee), 0) from stores3),
        'multi_store_fee', (select coalesce(sum(extra_fee), 0) from stores3),
        'store_count', (select count(*) from stores3 where any_ok),
        'grand_total', (select coalesce(sum(line_total) filter (where ok), 0) from fixed) - v_cdisc
                       + (select coalesce(sum(shipping), 0) from stores3)),
    'coupon', case when v_code is null then null else jsonb_build_object(
        'code', v_code, 'valid', v_coupon_ok, 'message', v_coupon_msg,
        'issuer', v_coupon.issuer, 'id', case when v_coupon_ok then v_coupon.id end) end,
    'count', (select coalesce(sum(qty), 0) from fixed),
    'has_issues', (select coalesce(bool_or(not ok), false) from fixed),
    'free_shipping_min', v_free_min, 'mode', p_mode)
  into v_result;
  return v_result;
end $function$;

CREATE OR REPLACE FUNCTION public.place_order(p_address uuid, p_coupon text DEFAULT NULL::text, p_notes text DEFAULT NULL::text, p_idempotency uuid DEFAULT NULL::uuid, p_payment text DEFAULT 'cod'::text, p_delivery text DEFAULT 'delivery'::text, p_pickup integer DEFAULT NULL::integer, p_points integer DEFAULT 0, p_currency text DEFAULT 'YER'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := private.require_user();
  v_addr record; v_cart jsonb; v_order public.orders; v_sub_id uuid; v_item_id uuid;
  s jsonb; it jsonb; v_i int := 0; v_coupon_id uuid; v_issuer text;
  v_mode text := private.resolve_mode(p_delivery); v_loc int; v_pickup int;
  v_cod boolean := p_payment = 'cod'; v_rate numeric; v_store_no int;
  v_pts int; v_pdisc numeric; v_pbase numeric; v_pleft numeric; v_share numeric; v_nstores int; v_k int := 0;
  v_cod_max numeric := (private.setting('cod_max_amount', '0'::jsonb))::text::numeric;
  v_window int := (private.setting('payment_window_minutes', '120'::jsonb))::text::int;
begin
  if p_idempotency is null then raise exception 'مفتاح الطلب مفقود'; end if;
  select * into v_order from public.orders where user_id = v_uid and idempotency_key = p_idempotency;
  if found then return jsonb_build_object('order_id', v_order.id, 'order_no', v_order.order_no, 'duplicate', true); end if;
  if (select count(*) from public.orders where user_id = v_uid and created_at > now() - interval '10 minutes') >= 5 then
    raise exception 'محاولات كثيرة، يرجى الانتظار قليلًا' using errcode = 'P0001';
  end if;

  if not private.payment_method_ok(p_payment) then raise exception 'طريقة الدفع غير متاحة'; end if;
  select rate into v_rate from public.currencies where code = upper(coalesce(p_currency, 'YER')) and is_active;
  if v_rate is null then raise exception 'العملة غير متاحة'; end if;

  select a.*, c.name_ar as city_name, c.governorate_id, g.name_ar as gov_name into v_addr
  from public.addresses a join public.cities c on c.id = a.city_id join public.governorates g on g.id = c.governorate_id
  where a.id = p_address and a.user_id = v_uid and a.archived_at is null;
  if not found then raise exception 'العنوان غير صالح'; end if;

  if v_mode = 'pickup' then
    if private.setting('public_pickup_enabled', 'false'::jsonb) <> 'true'::jsonb then raise exception 'الاستلام من نقطة غير متاح حاليًا'; end if;
    select id into v_pickup from public.locations where id = p_pickup and type = 'pickup' and is_active;
    if v_pickup is null then raise exception 'اختر نقطة استلام صالحة'; end if;
  end if;
  if v_mode in ('hub','pickup') then
    select id into v_loc from public.locations where type = 'branch' and is_active and governorate_id = v_addr.governorate_id order by id limit 1;
    if v_loc is not null and v_mode = 'hub' then v_mode := 'branch'; end if;
    if v_loc is null then select id into v_loc from public.locations where type = 'hub' and is_active order by id limit 1; end if;
    if v_loc is null then raise exception 'لا يوجد مركز تجميع مفعّل، تواصل مع الإدارة'; end if;
  end if;

  perform 1 from public.carts where user_id = v_uid for update;
  v_cart := private.apply_points(private.compute_cart(v_uid, p_coupon, v_addr.governorate_id, v_mode), v_uid, p_points);

  if (v_cart->>'count')::int = 0 then raise exception 'السلة فارغة'; end if;
  if (v_cart->>'has_issues')::boolean then
    raise exception 'بعض المنتجات في سلتك لم تعد متاحة بالكمية المطلوبة، راجع السلة' using errcode = 'P0001';
  end if;
  if v_cart->'coupon' is not null and v_cart->'coupon' <> 'null'::jsonb and not (v_cart->'coupon'->>'valid')::boolean then
    raise exception '%', v_cart->'coupon'->>'message';
  end if;
  if v_cod then
    if (select cod_blocked from public.profiles where id = v_uid) then
      raise exception 'الدفع عند الاستلام غير متاح لحسابك، اختر طريقة دفع أخرى';
    end if;
    if v_cod_max > 0 and (v_cart->'totals'->>'grand_total')::numeric > v_cod_max then
      raise exception 'الدفع عند الاستلام متاح للطلبات حتى % ر.ي، اختر طريقة دفع أخرى', v_cod_max;
    end if;
  end if;

  v_coupon_id := nullif(v_cart->'coupon'->>'id', '')::uuid;
  v_issuer := v_cart->'coupon'->>'issuer';
  v_pts := (v_cart->'points'->>'used')::int;
  v_pdisc := (v_cart->'points'->>'discount')::numeric;

  insert into public.orders (user_id, address_snapshot, governorate_id, status, payment_method, payment_status, payment_channel,
                             payment_due_at, subtotal, discount_total, shipping_total, grand_total, currency, fx_rate,
                             coupon_id, notes, idempotency_key, fulfillment, location_id, pickup_location_id,
                             points_used, points_discount, multi_store_fee)
  values (v_uid,
          jsonb_build_object('recipient_name', v_addr.recipient_name, 'phone', v_addr.phone,
                             'governorate', v_addr.gov_name, 'city', v_addr.city_name,
                             'district', v_addr.district, 'street', v_addr.street, 'details', v_addr.details),
          v_addr.governorate_id,
          (case when v_cod then 'confirmed' else 'pending_payment' end)::public.order_status,
          (case when v_cod then 'cod' when p_payment = 'transfer' then 'transfer' else 'wallet' end)::public.payment_method,
          (case when v_cod then 'cod_pending' else 'unpaid' end)::public.payment_status,
          p_payment,
          case when v_cod then null else now() + make_interval(mins => v_window) end,
          (v_cart->'totals'->>'original_subtotal')::numeric,
          (v_cart->'totals'->>'merchant_discount')::numeric + (v_cart->'totals'->>'coupon_discount')::numeric + v_pdisc,
          (v_cart->'totals'->>'shipping')::numeric,
          (v_cart->'totals'->>'grand_total')::numeric,
          upper(coalesce(p_currency, 'YER')), v_rate,
          v_coupon_id, left(p_notes, 500), p_idempotency, v_mode, v_loc, v_pickup, v_pts, v_pdisc,
          coalesce((v_cart->'totals'->>'multi_store_fee')::numeric, 0))
  returning * into v_order;

  insert into public.order_status_history (order_id, from_status, to_status, actor_id, reason)
  values (v_order.id, null, v_order.status::text, v_uid,
          case when v_cod then 'الدفع عند الاستلام' else 'بانتظار تأكيد الدفع عبر واتساب' end);

  if v_pts > 0 then
    insert into public.points_transactions (user_id, amount, kind, status, ref_id, note)
    values (v_uid, -v_pts, 'redeem_order', 'available', v_order.id, 'استبدال نقاط في الطلب ' || v_order.order_no);
  end if;
  if v_mode <> 'direct' then
    insert into public.order_delivery_codes (order_id, code) values (v_order.id, private.random_otp());
  end if;

  v_pbase := (v_cart->'totals'->>'subtotal')::numeric - (v_cart->'totals'->>'coupon_discount')::numeric;
  v_pleft := v_pdisc;
  select count(*) into v_nstores from jsonb_array_elements(v_cart->'stores') e where (e->>'any_ok')::boolean;

  for s in select * from jsonb_array_elements(v_cart->'stores') e where (e->>'any_ok')::boolean loop
    v_i := v_i + 1; v_k := v_k + 1;
    v_share := case when v_pdisc = 0 or v_pbase <= 0 then 0
                    when v_k = v_nstores then v_pleft
                    else round(v_pdisc * ((s->>'subtotal')::numeric - (s->>'store_coupon')::numeric - (s->>'platform_coupon')::numeric) / v_pbase, 2) end;
    v_pleft := v_pleft - v_share;
    select store_no into v_store_no from public.stores where id = (s->>'store_id')::uuid;

    insert into public.sub_orders (order_id, store_id, sub_no, status, subtotal, store_coupon_discount, platform_coupon_discount,
                                   points_discount, shipping_fee, total, commission_rate, commission_amount, merchant_net)
    values (v_order.id, (s->>'store_id')::uuid,
            'SUB-ST' || v_store_no || '-' || lpad(nextval('public.sub_no_seq')::text, 5, '0'),
            (case when v_cod then 'pending_merchant' else 'awaiting_payment' end)::public.sub_order_status,
            (s->>'subtotal')::numeric, (s->>'store_coupon')::numeric, (s->>'platform_coupon')::numeric, v_share,
            (s->>'shipping')::numeric, (s->>'total')::numeric - v_share, (s->>'commission_rate')::numeric,
            (s->>'commission')::numeric, (s->>'merchant_net')::numeric)
    returning id into v_sub_id;

    if v_mode = 'direct' then
      insert into public.delivery_codes (sub_order_id, code) values (v_sub_id, private.random_otp());
    end if;
    insert into public.order_status_history (order_id, sub_order_id, from_status, to_status, actor_id)
    values (v_order.id, v_sub_id, null, case when v_cod then 'pending_merchant' else 'awaiting_payment' end, v_uid);
    insert into public.order_price_components (sub_order_id, type, amount, borne_by)
    values (v_sub_id, 'shipping', (s->>'shipping')::numeric, 'customer'),
           (v_sub_id, 'commission', (s->>'commission')::numeric, 'store');
    if v_share > 0 then
      insert into public.order_price_components (sub_order_id, type, amount, borne_by) values (v_sub_id, 'points', -v_share, 'platform');
    end if;

    for it in select * from jsonb_array_elements(v_cart->'items') e where e->>'store_id' = s->>'store_id' loop
      update public.inventory_levels
         set qty_on_hand = qty_on_hand - (it->>'qty')::int, updated_at = now()
       where offer_id = (it->>'offer_id')::uuid and qty_available >= (it->>'qty')::int;
      if not found then raise exception 'نفدت كمية "%" أثناء إتمام الطلب', it->>'name' using errcode = 'P0001'; end if;
      insert into public.inventory_movements (offer_id, delta_on_hand, reason, ref_id, actor_id)
      values ((it->>'offer_id')::uuid, -(it->>'qty')::int, 'order_commit', v_order.id, v_uid);

      insert into public.order_items (order_id, sub_order_id, offer_id, product_id, product_name, variant_name, image_url,
                                      unit_price, merchant_discount_unit, coupon_discount, qty, line_total)
      values (v_order.id, v_sub_id, (it->>'offer_id')::uuid, (it->>'product_id')::uuid, it->>'name',
              nullif(it->>'variant', 'افتراضي'), it->>'image',
              (it->>'unit_price')::numeric, (it->>'unit_discount')::numeric, (it->>'coupon_share')::numeric,
              (it->>'qty')::int, (it->>'line_total')::numeric - (it->>'coupon_share')::numeric)
      returning id into v_item_id;

      insert into public.order_price_components (sub_order_id, order_item_id, type, amount, borne_by)
      values (v_sub_id, v_item_id, 'base', (it->>'unit_price')::numeric * (it->>'qty')::int, 'customer');
      if (it->>'unit_discount')::numeric > 0 then
        insert into public.order_price_components (sub_order_id, order_item_id, type, amount, borne_by)
        values (v_sub_id, v_item_id, 'merchant_discount', -(it->>'unit_discount')::numeric * (it->>'qty')::int, 'store');
      end if;
      if (it->>'coupon_share')::numeric > 0 then
        insert into public.order_price_components (sub_order_id, order_item_id, type, source_id, amount, borne_by)
        values (v_sub_id, v_item_id, case when v_issuer = 'store' then 'store_coupon' else 'platform_coupon' end,
                v_coupon_id, -(it->>'coupon_share')::numeric, case when v_issuer = 'store' then 'store' else 'platform' end);
      end if;
      insert into public.activity_events (user_id, event, product_id) values (v_uid, 'purchase', (it->>'product_id')::uuid);
    end loop;

    if v_cod then
      perform private.notify_store((s->>'store_id')::uuid, 'طلب جديد',
        'لديك طلب فرعي جديد بقيمة ' || (s->>'subtotal'), '/merchant/orders/' || v_sub_id);
    end if;
  end loop;

  if v_coupon_id is not null then
    update public.coupons set used_count = used_count + 1
     where id = v_coupon_id and (usage_limit is null or used_count < usage_limit);
    if not found then raise exception 'تم استنفاد هذا الكوبون'; end if;
    insert into public.coupon_redemptions (coupon_id, order_id, user_id, amount)
    values (v_coupon_id, v_order.id, v_uid, (v_cart->'totals'->>'coupon_discount')::numeric);
  end if;

  delete from public.cart_items where cart_id = (select id from public.carts where user_id = v_uid);

  perform private.notify(v_uid, 'تم استلام طلبك ' || v_order.order_no,
    case when v_cod then 'سيتم تجهيز طلبك. الدفع عند الاستلام.'
         else 'أكمل الدفع عبر واتساب خلال ' || v_window || ' دقيقة ليبدأ تجهيز طلبك.' end,
    '/account/orders/' || v_order.id, 'order');

  return jsonb_build_object('order_id', v_order.id, 'order_no', v_order.order_no, 'invoice_no', v_order.invoice_no,
                            'payment', p_payment, 'grand_total', v_order.grand_total, 'currency', v_order.currency,
                            'fx_rate', v_rate, 'due_at', v_order.payment_due_at, 'duplicate', false);
end $function$;
