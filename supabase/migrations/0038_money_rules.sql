-- قواعد المال المعتمدة من صاحب المشروع (2026-12-27):
--   • الدفع عند الاستلام لمحافظات تحددها الإدارة (أمانة العاصمة)  • العمولة قبل كود الخصم أيًّا كان مصدره
--   • نقاط مقابل تقييم المنتج يتحملها متجره، بدل نقاط الشراء      • تصحيح خصم المرتجع عند استخدام كوبون المنصة

-- ===== 1) الدفع عند الاستلام =====
insert into public.app_settings (key, value) values ('public_cod_governorates', '[1]'::jsonb) on conflict (key) do nothing;

create or replace function private.cod_state(p_user uuid, p_gov smallint, p_total numeric) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_max numeric := (private.setting('cod_max_amount', '0'::jsonb))::text::numeric;
        v_govs jsonb := private.setting('public_cod_governorates', 'null'::jsonb); v_reason text;
begin
  if (select cod_blocked from public.profiles where id = p_user) then
    v_reason := 'الدفع عند الاستلام غير متاح لحسابك، اختر طريقة دفع أخرى';
  elsif jsonb_typeof(v_govs) = 'array' and p_gov is not null and not v_govs @> to_jsonb(p_gov) then
    v_reason := case when jsonb_array_length(v_govs) = 0 then 'الدفع عند الاستلام غير متاح حاليًا، اختر طريقة دفع أخرى'
      else 'الدفع عند الاستلام متاح لعناوين ' || (select string_agg(name_ar, ' و' order by sort) from public.governorates where v_govs @> to_jsonb(id)) || ' فقط، اختر طريقة دفع أخرى' end;
  elsif v_max > 0 and p_total > v_max then
    v_reason := 'الدفع عند الاستلام متاح للطلبات حتى ' || to_char(v_max, 'FM999,999,999') || ' ر.ي شاملة التوصيل، اختر طريقة دفع أخرى';
  end if;
  return jsonb_build_object('ok', v_reason is null, 'reason', v_reason);
end $$;
revoke all on function private.cod_state(uuid, smallint, numeric) from public, anon, authenticated;

do $$
declare d text; a int; b int; t text;
begin
  -- السلة تخبر الواجهة مسبقًا بسبب عدم الإتاحة
  d := pg_get_functiondef('public.get_cart(text,uuid,text,integer)'::regprocedure);
  t := '  return private.apply_points(private.compute_cart(v_uid, p_coupon, v_gov, private.resolve_mode(p_delivery)), v_uid, p_points);';
  if position(t in d) = 0 then raise exception 'get_cart تغيّرت'; end if;
  d := replace(d, t, '  v_cart := private.apply_points(private.compute_cart(v_uid, p_coupon, v_gov, private.resolve_mode(p_delivery)), v_uid, p_points);
  return v_cart || jsonb_build_object(''cod'', private.cod_state(v_uid, v_gov, (v_cart->''totals''->>''grand_total'')::numeric));');
  execute replace(d, 'v_gov smallint;', 'v_gov smallint; v_cart jsonb;');

  -- وإنشاء الطلب يعيد الفحص نفسه من العنوان المحفوظ
  d := pg_get_functiondef('public.place_order(uuid,text,text,uuid,text,text,integer,integer,text)'::regprocedure);
  a := position('    if (select cod_blocked from public.profiles where id = v_uid) then' in d);
  t := 'اختر طريقة دفع أخرى'', v_cod_max;' || chr(10) || '    end if;' || chr(10);
  b := position(t in d) + length(t);
  if a = 0 or b <= a then raise exception 'place_order تغيّرت'; end if;
  execute left(d, a - 1) || '    if not (private.cod_state(v_uid, v_addr.governorate_id, (v_cart->''totals''->>''grand_total'')::numeric)->>''ok'')::boolean then
      raise exception ''%'', private.cod_state(v_uid, v_addr.governorate_id, (v_cart->''totals''->>''grand_total'')::numeric)->>''reason'';
    end if;' || chr(10) || substr(d, b);

  -- ===== 2) العمولة على السعر قبل كود الخصم (لا تتجاوز ما بقي للتاجر) =====
  d := pg_get_functiondef('private.compute_cart(uuid,text,smallint,text)'::regprocedure);
  t := 'round((coalesce(s.subtotal,0) - s.store_coupon) * s.commission_rate / 100, 2) as commission';
  if position(t in d) = 0 then raise exception 'compute_cart تغيّرت'; end if;
  execute replace(d, t, 'least(round(coalesce(s.subtotal,0) * s.commission_rate / 100, 2), coalesce(s.subtotal,0) - s.store_coupon) as commission');
end $$;

-- ===== 3) ما يُسترد من التاجر عن المرتجع = صافيه الفعلي من هذا المنتج (بلا أثر لكوبون المنصة أو النقاط) =====
create or replace function private.return_net(p_return uuid) returns numeric
language sql stable security definer set search_path to '' as $$
  select round((l.gross - case when so.store_coupon_discount > 0 then i.coupon_discount else 0 end
                - so.commission_amount * l.gross / nullif(so.subtotal, 0)) * r.qty / nullif(i.qty, 0), 2)
  from public.returns r join public.sub_orders so on so.id = r.sub_order_id join public.order_items i on i.id = r.order_item_id
  cross join lateral (select i.line_total + i.coupon_discount as gross) l
  where r.id = p_return
$$;
revoke all on function private.return_net(uuid) from public, anon, authenticated;
do $$
declare d text := pg_get_functiondef('public.admin_generate_settlement(uuid)'::regprocedure);
  t text := 'sum(i.line_total / i.qty * r.qty * (1 - so.commission_rate / 100))';
begin
  if position(t in d) = 0 then raise exception 'admin_generate_settlement تغيّرت'; end if;
  execute replace(d, t, 'sum(private.return_net(r.id))');
end $$;

-- ===== 4) نقاط التقييم =====
insert into public.ledger_accounts (code, name, type) values ('points_liability', 'نقاط عملاء ممولة من المتاجر', 'liability') on conflict (code) do nothing;
alter table public.store_charges drop constraint store_charges_kind_check;
alter table public.store_charges add constraint store_charges_kind_check
  check (kind in ('subscription','story','ad','adjustment','return_fee','penalty','review_points'));

create table if not exists public.review_rewards (
  id            uuid primary key default gen_random_uuid(),
  review_id     uuid not null references public.reviews (id) on delete restrict,
  order_item_id uuid not null unique references public.order_items (id) on delete restrict,  -- مرة واحدة لكل منتج في الطلب
  order_id      uuid not null references public.orders (id) on delete restrict,
  product_id    uuid not null references public.products (id) on delete restrict,
  store_id      uuid not null references public.stores (id) on delete restrict,
  user_id       uuid not null references public.profiles (id) on delete restrict,
  unit_price      numeric(12,2) not null,           -- السعر قبل كل الخصومات
  qty             int not null check (qty > 0),
  spend_per_point numeric(12,2) not null check (spend_per_point > 0),  -- المعدل وقت التقييم: لا يتأثر بتغيير الإعدادات
  point_value     numeric(12,4) not null check (point_value > 0),
  points          int not null check (points >= 0),
  cost            numeric(12,2) not null check (cost >= 0),
  status        text not null default 'pending' check (status in ('pending','granted','void')),
  available_at  timestamptz not null,
  charge_id     uuid references public.store_charges (id) on delete restrict,
  created_at    timestamptz not null default now(),
  decided_at    timestamptz
);
create index if not exists review_rewards_due_idx on public.review_rewards (available_at) where status = 'pending';
create index if not exists review_rewards_user_idx on public.review_rewards (user_id, created_at desc);
create index if not exists review_rewards_store_idx on public.review_rewards (store_id, created_at desc);
create index if not exists review_rewards_charge_idx on public.review_rewards (charge_id);
create index if not exists review_rewards_review_idx on public.review_rewards (review_id);
create index if not exists review_rewards_order_idx on public.review_rewards (order_id);
create index if not exists review_rewards_product_idx on public.review_rewards (product_id);
alter table public.review_rewards enable row level security;
revoke all on public.review_rewards from anon, authenticated;
grant select on public.review_rewards to authenticated;
create policy "review rewards read" on public.review_rewards for select to authenticated
  using ((select private.store_perm(store_id, 'finance')) or (select private.is_finance()));

create table if not exists public.delivery_reviews (
  order_id   uuid primary key references public.orders (id) on delete restrict,
  user_id    uuid not null references public.profiles (id) on delete restrict,
  rating     int not null check (rating between 1 and 5),
  comment    text check (char_length(comment) <= 500),
  points     int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists delivery_reviews_user_idx on public.delivery_reviews (user_id);
alter table public.delivery_reviews enable row level security;
revoke all on public.delivery_reviews from anon, authenticated;
grant select on public.delivery_reviews to authenticated;
create policy "delivery reviews read" on public.delivery_reviews for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));

create unique index if not exists points_tx_once_idx on public.points_transactions (user_id, kind, ref_id) where ref_id is not null and kind in ('review','purchase');

/** يمنح النقاط المستحقة بعد انتهاء مهلة الإرجاع، ويسجل تكلفتها على متجر المنتج في الخطوة نفسها */
create or replace function private.release_review_rewards(p_review uuid default null) returns int
language plpgsql security definer set search_path to '' as $$
declare r public.review_rewards; v_qty int; v_sub text; v_rev text; v_name text; v_pts int; v_cost numeric; v_charge uuid; v_n int := 0;
begin
  for r in select * from public.review_rewards w where w.status = 'pending' and w.available_at <= now() and (p_review is null or w.review_id = p_review)
             and not exists (select 1 from public.returns x where x.order_item_id = w.order_item_id and x.status in ('requested','approved','received'))
           order by w.available_at limit 300 for update skip locked loop
    select i.qty - i.qty_cancelled - coalesce((select sum(x.qty) from public.returns x where x.order_item_id = i.id and x.status = 'refunded'), 0),
           so.status::text, i.product_name into v_qty, v_sub, v_name
      from public.order_items i join public.sub_orders so on so.id = i.sub_order_id where i.id = r.order_item_id;
    select status into v_rev from public.reviews where id = r.review_id;
    v_pts := floor(r.unit_price * greatest(v_qty, 0) / r.spend_per_point)::int;
    if v_pts <= 0 or v_sub not in ('delivered','return_in_progress') or v_rev <> 'published'
       or not coalesce((private.loyalty()->>'enabled')::boolean, false) then
      update public.review_rewards set status = 'void', decided_at = now() where id = r.id;
      continue;
    end if;
    v_cost := round(v_pts * r.point_value, 2);
    insert into public.points_transactions (user_id, amount, kind, status, ref_id, note)
    values (r.user_id, v_pts, 'review', 'available', r.review_id, left('مكافأة تقييم: ' || v_name, 200));
    insert into public.store_charges (store_id, kind, amount, prepaid, status, ref_id, note)
    values (r.store_id, 'review_points', v_cost, false, 'pending', r.id, left('مكافأة تقييم منتج: ' || v_name, 200)) returning id into v_charge;
    perform private.post_entry('review_points', v_charge, 'نقاط تقييم منتج', jsonb_build_array(
      jsonb_build_object('account', 'merchant_receivable', 'debit', v_cost, 'store_id', r.store_id),
      jsonb_build_object('account', 'points_liability', 'credit', v_cost, 'store_id', r.store_id)));
    update public.review_rewards set status = 'granted', decided_at = now(), charge_id = v_charge, qty = v_qty, points = v_pts, cost = v_cost where id = r.id;
    perform private.notify(r.user_id, 'أُضيفت ' || v_pts || ' نقطة إلى رصيدك', 'مكافأة تقييم: ' || v_name, '/account/rewards', 'system');
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function private.release_review_rewards(uuid) from public, anon, authenticated;

create or replace function private.points_on_review() returns trigger
language plpgsql security definer set search_path to '' as $$
declare l jsonb := private.loyalty(); v_spend numeric := coalesce((l->>'review_spend_per_point')::numeric, 0); v_val numeric := coalesce((l->>'point_value')::numeric, 1);
        i public.order_items; v_del timestamptz; v_days int := (private.setting('public_return_days', '7'::jsonb))::text::int; v_pts int; v_qty int;
begin
  if not coalesce((l->>'enabled')::boolean, false) or v_spend <= 0 or v_val <= 0 or new.status <> 'published' then return null; end if;
  select * into i from public.order_items where id = new.order_item_id;
  select delivered_at into v_del from public.sub_orders where id = i.sub_order_id;
  v_qty := i.qty - i.qty_cancelled;
  v_pts := floor(i.unit_price * v_qty / v_spend)::int;
  if v_qty < 1 or v_pts < 1 then return null; end if;
  insert into public.review_rewards (review_id, order_item_id, order_id, product_id, store_id, user_id, unit_price, qty, spend_per_point, point_value, points, cost, available_at)
  values (new.id, i.id, i.order_id, new.product_id, new.store_id, new.user_id, i.unit_price, v_qty, v_spend, v_val, v_pts, round(v_pts * v_val, 2),
          coalesce(v_del, now()) + make_interval(days => v_days))
  on conflict (order_item_id) do nothing;
  perform private.release_review_rewards(new.id);
  return null;
end $$;

create or replace function public.order_review_info(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_uid uuid := private.require_user(); l jsonb := private.loyalty(); v_on boolean := coalesce((l->>'enabled')::boolean, false);
        v_spend numeric := coalesce((l->>'review_spend_per_point')::numeric, 0); v_days int := (private.setting('public_return_days', '7'::jsonb))::text::int;
        v_dlv boolean := v_on and coalesce((l->>'delivery_review_enabled')::boolean, false);
begin
  if not exists (select 1 from public.orders where id = p_order and user_id = v_uid) then raise exception 'الطلب غير موجود' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.product_name, 'variant', i.variant_name, 'image', i.image_url,
        'points', case when v_on and v_spend > 0 then floor(i.unit_price * (i.qty - i.qty_cancelled) / v_spend)::int else 0 end,
        'available_at', so.delivered_at + make_interval(days => v_days)) order by i.product_name, i.id)
      from public.order_items i join public.sub_orders so on so.id = i.sub_order_id
      where i.order_id = p_order and so.status = 'delivered' and i.qty > i.qty_cancelled
        and not exists (select 1 from public.reviews v where v.order_item_id = i.id)), '[]'::jsonb),
    'delivery', case when v_dlv and exists (select 1 from public.orders where id = p_order and status = 'delivered')
                      and not exists (select 1 from public.delivery_reviews where order_id = p_order)
                 then jsonb_build_object('points', greatest(coalesce((l->>'delivery_review_points')::int, 0), 0)) end);
end $$;

create or replace function public.submit_order_reviews(p_order uuid, p_reviews jsonb, p_delivery jsonb default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := private.require_user(); e jsonb; v_ids uuid[] := '{}'; l jsonb := private.loyalty(); v_pts int := 0; v_dp int := 0; v_n int;
begin
  perform 1 from public.orders where id = p_order and user_id = v_uid for update;
  if not found then raise exception 'الطلب غير موجود' using errcode = 'P0002'; end if;
  if jsonb_typeof(coalesce(p_reviews, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_reviews, '[]'::jsonb)) > 60 then raise exception 'تقييمات غير صالحة'; end if;
  for e in select * from jsonb_array_elements(coalesce(p_reviews, '[]'::jsonb)) loop
    if not exists (select 1 from public.order_items where id = (e->>'item')::uuid and order_id = p_order) then raise exception 'المنتج ليس ضمن هذا الطلب'; end if;
    if coalesce((e->>'rating')::int, 0) not between 1 and 5 then raise exception 'اختر من نجمة إلى خمس'; end if;
    if exists (select 1 from public.reviews where order_item_id = (e->>'item')::uuid) then continue; end if;  -- إعادة الإرسال لا تكرر شيئًا
    perform public.submit_review((e->>'item')::uuid, (e->>'rating')::int, e->>'comment');
    v_ids := v_ids || (e->>'item')::uuid;
  end loop;
  if p_delivery is not null and jsonb_typeof(p_delivery) = 'object' and coalesce((l->>'enabled')::boolean, false) and coalesce((l->>'delivery_review_enabled')::boolean, false)
     and exists (select 1 from public.orders where id = p_order and status = 'delivered') then
    if coalesce((p_delivery->>'rating')::int, 0) not between 1 and 5 then raise exception 'قيّم التوصيل من نجمة إلى خمس'; end if;
    v_dp := greatest(coalesce((l->>'delivery_review_points')::int, 0), 0);
    insert into public.delivery_reviews (order_id, user_id, rating, comment, points)
    values (p_order, v_uid, (p_delivery->>'rating')::int, nullif(left(trim(p_delivery->>'comment'), 500), ''), v_dp) on conflict do nothing;
    get diagnostics v_n = row_count;
    if v_n = 0 then v_dp := 0; elsif v_dp > 0 then
      insert into public.points_transactions (user_id, amount, kind, status, ref_id, note) values (v_uid, v_dp, 'review', 'available', p_order, 'مكافأة تقييم التوصيل');
    end if;
  end if;
  select coalesce(sum(points), 0) into v_pts from public.review_rewards where order_item_id = any(v_ids) and status <> 'void';
  return jsonb_build_object('reviews', cardinality(v_ids), 'points', v_pts, 'delivery_points', v_dp,
    'pending', (select coalesce(sum(points), 0) from public.review_rewards where order_item_id = any(v_ids) and status = 'pending'),
    'available_at', (select max(available_at) from public.review_rewards where order_item_id = any(v_ids) and status = 'pending'));
end $$;
revoke all on function public.order_review_info(uuid), public.submit_order_reviews(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.order_review_info(uuid), public.submit_order_reviews(uuid, jsonb, jsonb) to authenticated;

do $$
declare d text; t text;
begin
  -- الإفراج الدوري
  d := pg_get_functiondef('private.release_points()'::regprocedure); t := '  return v_n;';
  if position(t in d) = 0 then raise exception 'release_points تغيّرت'; end if;
  execute replace(d, t, '  v_n := v_n + private.release_review_rewards();' || chr(10) || t);
  -- الرصيد المنتظر في صفحة المكافآت
  d := pg_get_functiondef('public.loyalty_center()'::regprocedure);
  t := '(select coalesce(sum(amount), 0) from public.points_transactions where user_id = v_uid and status = ''pending'')';
  if position(t in d) = 0 then raise exception 'loyalty_center تغيّرت'; end if;
  execute replace(d, t, t || ' + (select coalesce(sum(points), 0) from public.review_rewards where user_id = v_uid and status = ''pending'')');
  -- كشف التاجر: تفاصيل مكافأة التقييم برابط المنتج، والمرتجعات كبند مستقل
  d := pg_get_functiondef('public.merchant_statement(uuid,date,date)'::regprocedure);
  t := '''prepaid'', c.prepaid, ''status'', c.status)';
  if position(t in d) = 0 or position('       union all' || chr(10) || '       select jsonb_build_object(''at'', s.paid_at' in d) = 0 then raise exception 'merchant_statement تغيّرت'; end if;
  d := replace(d, t, '''prepaid'', c.prepaid, ''status'', c.status,
                 ''review'', (select jsonb_build_object(''product'', p.name, ''slug'', p.slug, ''points'', w.points, ''point_value'', w.point_value, ''base'', w.unit_price * w.qty, ''order_no'', o.order_no)
                            from public.review_rewards w join public.products p on p.id = w.product_id join public.orders o on o.id = w.order_id where w.charge_id = c.id))');
  execute replace(d, '       union all' || chr(10) || '       select jsonb_build_object(''at'', s.paid_at', '       union all
       select jsonb_build_object(''at'', r.updated_at, ''type'', ''return'', ''ref'', so.sub_no, ''gross'', 0, ''commission'', 0, ''amount'', -private.return_net(r.id), ''settled'', so.settlement_id is not null)
       from public.returns r join public.sub_orders so on so.id = r.sub_order_id
       where so.store_id = p_store and r.status = ''refunded'' and r.updated_at >= v_from and r.updated_at < v_to
       union all' || chr(10) || '       select jsonb_build_object(''at'', s.paid_at');
  -- عند استبدال النقاط: يُستهلك أولًا ما موّلته المتاجر، والباقي مصروف على المنصة
  d := pg_get_functiondef('private.ledger_on_sub()'::regprocedure);
  t := '      jsonb_build_object(''account'', ''promo_expense'', ''debit'', v_promo),';
  if position(t in d) = 0 then raise exception 'ledger_on_sub تغيّرت'; end if;
  d := replace(d, t, '      jsonb_build_object(''account'', ''promo_expense'', ''debit'', v_promo - v_funded),
      jsonb_build_object(''account'', ''points_liability'', ''debit'', v_funded),');
  d := replace(d, 'v_promo numeric;', 'v_promo numeric; v_funded numeric;');
  execute replace(d, '    v_promo := new.platform_coupon_discount + new.points_discount;', '    v_promo := new.platform_coupon_discount + new.points_discount;
    select least(new.points_discount, greatest(coalesce(sum(credit - debit), 0), 0)) into v_funded from public.journal_lines where account = ''points_liability'';');
  -- حدود المحاولات
  d := pg_get_functiondef('private.check_request()'::regprocedure); t := '      (''submit_review'',         20, interval ''10 minutes''),';
  if position(t in d) = 0 then raise exception 'check_request تغيّرت'; end if;
  execute replace(d, t, t || chr(10) || '      (''submit_order_reviews'',  10, interval ''10 minutes''),');
end $$;

-- ===== 5) الإعدادات المعتمدة: نقطة لكل 100 ريال، وإيقاف نقاط الشراء (الأرصدة السابقة لا تُمس) =====
update public.app_settings set value = (value - 'review_points') || '{"purchase_percent":0,"review_spend_per_point":100,"delivery_review_enabled":false,"delivery_review_points":0}'::jsonb, updated_at = now()
where key = 'public_loyalty';
-- باقة تُباع ولا تظهر في أي شاشة: تتوقف حتى تُبنى
update public.ad_packages set is_active = false where placement = 'search';
