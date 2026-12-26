-- المزايا والعروض (11.1) والمتاجر العالمية (11.2)

-- ===== 1) صفحة المزايا: لا يظهر كوبون للعموم إلا إذا طلب صاحبه عرضه =====
alter table public.coupons add column if not exists is_listed boolean not null default false;
create index if not exists coupons_listed_idx on public.coupons (ends_at) where is_listed;

create or replace function public.benefits_center() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_on boolean := coalesce((private.loyalty()->>'enabled')::boolean, false); v_from timestamptz := now() - interval '60 days'; v_uid uuid := auth.uid();
begin
  return jsonb_build_object(
    'coupons', coalesce((select jsonb_agg(x order by (x->>'ended')::boolean, x->>'ends_at') from (
      select jsonb_build_object('code', c.code, 'type', c.type, 'value', c.value, 'max_discount', c.max_discount, 'min_cart', c.min_cart_value,
        'per_user', c.per_user_limit, 'starts_at', c.starts_at, 'ends_at', c.ends_at, 'store', case when s.id is not null then jsonb_build_object('name', s.name, 'slug', s.slug) end,
        'ended', (not c.is_active or coalesce(c.ends_at <= now(), false) or (c.usage_limit is not null and c.used_count >= c.usage_limit))) x
      from public.coupons c left join public.stores s on s.id = c.store_id
      where c.is_listed and c.assigned_user_id is null and c.starts_at <= now() and (c.store_id is null or s.status = 'active')
        and (c.is_active or c.ends_at is not null) and (c.ends_at is null or c.ends_at > v_from)
      order by c.ends_at nulls first limit 100) t), '[]'::jsonb),
    'packs', case when v_on then coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'description', p.description, 'count', jsonb_array_length(p.coupons),
        'total', (select sum((e->>'value')::numeric) from jsonb_array_elements(p.coupons) e), 'valid_days', p.valid_days, 'new_users_only', p.new_users_only, 'ends_at', p.ends_at,
        'ended', (not p.is_active or coalesce(p.ends_at <= now(), false)),
        'done', v_uid is not null and exists (select 1 from public.coupon_pack_claims c where c.pack_id = p.id and c.user_id = v_uid)) order by p.id desc)
      from public.coupon_packs p where p.starts_at <= now() and (p.is_active or p.ends_at is not null) and (p.ends_at is null or p.ends_at > v_from)), '[]'::jsonb) else '[]'::jsonb end,
    'gifts', case when v_on then coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'title', g.title, 'description', g.description, 'pick_count', g.pick_count, 'min_orders', g.min_orders,
        'options', (select coalesce(jsonb_agg(e->>'title'), '[]'::jsonb) from jsonb_array_elements(g.options) e), 'ends_at', g.ends_at,
        'ended', (not g.is_active or coalesce(g.ends_at <= now(), false)),
        'done', v_uid is not null and exists (select 1 from public.gift_claims c where c.campaign_id = g.id and c.user_id = v_uid)) order by g.id desc)
      from public.gift_campaigns g where g.starts_at <= now() and (g.is_active or g.ends_at is not null) and (g.ends_at is null or g.ends_at > v_from)), '[]'::jsonb) else '[]'::jsonb end,
    'raffles', case when v_on then coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'description', r.description, 'prize', r.prize, 'image_url', r.image_url,
        'entry_cost', r.entry_cost, 'winners_count', r.winners_count, 'starts_at', r.starts_at, 'ends_at', r.ends_at, 'drawn_at', r.drawn_at, 'ended', (r.status <> 'open' or r.ends_at <= now()),
        'entries', (select count(*) from public.raffle_entries e where e.raffle_id = r.id),
        -- الاسم الأول فقط للفائزين
        'winners', (select coalesce(jsonb_agg(split_part(coalesce(p.full_name, 'فائز'), ' ', 1)), '[]'::jsonb) from public.raffle_entries e join public.profiles p on p.id = e.user_id where e.raffle_id = r.id and e.is_winner and r.status = 'drawn'),
        'done', v_uid is not null and exists (select 1 from public.raffle_entries e where e.raffle_id = r.id and e.user_id = v_uid)) order by r.ends_at desc)
      from public.raffles r where r.status <> 'cancelled' and r.starts_at <= now() and r.ends_at > v_from), '[]'::jsonb) else '[]'::jsonb end);
end $$;
revoke all on function public.benefits_center() from public;
grant execute on function public.benefits_center() to anon, authenticated;

-- ===== 2) المتاجر العالمية =====
create table public.global_stores (
  id         smallint generated always as identity primary key,
  name       text not null check (char_length(name) between 2 and 40),
  domains    text[] not null check (cardinality(domains) between 1 and 10),
  note       text check (char_length(note) <= 300),
  color      text not null default '#0D2B2C' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  sort       smallint not null default 0,
  is_active  boolean not null default true
);
insert into public.global_stores (name, domains, note, sort) values
  ('SHEIN', '{shein.com}', 'انسخ رابط كل منتج مع المقاس واللون', 1),
  ('AliExpress', '{aliexpress.com,aliexpress.us}', 'انسخ رابط كل منتج مع النوع المطلوب', 2),
  ('Amazon', '{amazon.com,amazon.ae,amazon.sa,amazon.eg}', null, 3),
  ('Noon', '{noon.com}', null, 4),
  ('Trendyol', '{trendyol.com}', null, 5);
alter table public.global_stores enable row level security;
revoke all on public.global_stores from anon, authenticated;
grant select on public.global_stores to anon, authenticated;
grant insert, update on public.global_stores to authenticated;
create policy "global stores read" on public.global_stores for select using (is_active or (select private.is_staff()));
create policy "global stores insert" on public.global_stores for insert to authenticated with check ((select private.is_admin()));
create policy "global stores update" on public.global_stores for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create trigger zz_touch_pages after insert or update on public.global_stores for each row execute function private.trg_touch_pages();

create sequence public.global_order_seq start 1001;
create table public.global_orders (
  id             uuid primary key default gen_random_uuid(),
  order_no       text not null unique default 'GLB-' || nextval('public.global_order_seq'),
  idempotency_key uuid not null,
  user_id        uuid not null references public.profiles (id) on delete restrict,
  store_id       smallint not null references public.global_stores (id) on delete restrict,
  status         text not null default 'submitted' check (status in ('submitted','quoted','awaiting_payment','paid','purchased','shipped','arrived','delivered','rejected','cancelled')),
  items          jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 40),
  note           text check (char_length(note) <= 1000),
  address_snapshot jsonb not null,
  -- التسعير: يثبت سعر الصرف مع العرض
  fx_currency    text check (fx_currency ~ '^[A-Z]{3}$'),
  foreign_total  numeric(12,2) check (foreign_total > 0),
  fx_rate        numeric(14,4) check (fx_rate > 0),
  shipping_fee   numeric(12,2) check (shipping_fee >= 0),
  service_fee    numeric(12,2) check (service_fee >= 0),
  other_fee      numeric(12,2) check (other_fee >= 0),
  total          numeric(14,2) check (total > 0),
  eta_min_days   smallint check (eta_min_days > 0),
  eta_max_days   smallint check (eta_max_days >= eta_min_days),
  quote_note     text check (char_length(quote_note) <= 1000),
  quoted_at      timestamptz, quoted_by uuid references public.profiles (id) on delete set null, quote_expires_at timestamptz,
  accepted_at    timestamptz,
  payment_channel text, payment_ref text check (char_length(payment_ref) <= 120), paid_at timestamptz, paid_by uuid references public.profiles (id) on delete set null,
  purchase_cost  numeric(14,2) check (purchase_cost >= 0), tracking text check (char_length(tracking) <= 120),
  closed_reason  text check (char_length(closed_reason) <= 500), refund_ref text check (char_length(refund_ref) <= 120), refunded_at timestamptz,
  created_at     timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (user_id, idempotency_key),
  check (status in ('submitted','rejected','cancelled') or total is not null),
  check (status not in ('paid','purchased','shipped','arrived','delivered') or paid_at is not null)
);
create index global_orders_user_idx on public.global_orders (user_id, created_at desc);
create index global_orders_status_idx on public.global_orders (status, created_at desc);
create index global_orders_store_idx on public.global_orders (store_id);
create index global_orders_quoted_by_idx on public.global_orders (quoted_by);
create index global_orders_paid_by_idx on public.global_orders (paid_by);
create unique index global_orders_ref_idx on public.global_orders (payment_channel, lower(payment_ref)) where payment_ref is not null;
create table public.global_order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.global_orders (id) on delete restrict,
  status text not null, note text, actor_id uuid references public.profiles (id) on delete set null, created_at timestamptz not null default now()
);
create index global_order_events_order_idx on public.global_order_events (order_id, created_at);
create index global_order_events_actor_idx on public.global_order_events (actor_id);
alter table public.global_orders enable row level security;
alter table public.global_order_events enable row level security;
revoke all on public.global_orders, public.global_order_events from anon, authenticated;
revoke all on sequence public.global_order_seq from anon, authenticated;
-- كلفة الشراء ومن نفّذ الإجراءات لا تُقرأ مباشرة؛ العميل والإدارة يقرآن عبر الدوال
create trigger trg_global_orders_updated before update on public.global_orders for each row execute function private.set_updated_at();

insert into public.ledger_accounts (code, name, type) values ('global_revenue', 'إيراد الطلبات العالمية', 'revenue'), ('global_cost', 'كلفة شراء الطلبات العالمية', 'expense') on conflict (code) do nothing;
insert into public.app_settings (key, value) values ('global_quote_hours', '48'::jsonb), ('public_global_enabled', 'true'::jsonb) on conflict (key) do nothing;

create or replace function private.global_status_label(s text) returns text language sql immutable set search_path to '' as $$
  select case s when 'submitted' then 'بانتظار التسعير' when 'quoted' then 'السعر جاهز لموافقتك' when 'awaiting_payment' then 'بانتظار الدفع' when 'paid' then 'تم الدفع' when 'purchased' then 'تم الشراء من المتجر'
    when 'shipped' then 'في الشحن الدولي' when 'arrived' then 'وصل إلى اليمن' when 'delivered' then 'تم التسليم' when 'rejected' then 'تعذّر تنفيذه' when 'cancelled' then 'ملغي' else s end
$$;
create or replace function private.global_log(p_order uuid, p_status text, p_note text) returns void
language sql security definer set search_path to '' as $$
  insert into public.global_order_events (order_id, status, note, actor_id) values (p_order, p_status, nullif(left(trim(p_note), 500), ''), auth.uid())
$$;
create or replace function private.global_json(o public.global_orders, p_staff boolean) returns jsonb
language sql stable security definer set search_path to '' as $$
  select (to_jsonb(o) - 'idempotency_key' - case when p_staff then array[]::text[] else array['purchase_cost','quoted_by','paid_by','user_id'] end)
    || jsonb_build_object('store', (select jsonb_build_object('name', name, 'color', color) from public.global_stores where id = o.store_id),
         'quote_expired', o.status = 'quoted' and o.quote_expires_at <= now(),
         'events', (select coalesce(jsonb_agg(jsonb_build_object('status', e.status, 'note', e.note, 'at', e.created_at) order by e.created_at, e.id), '[]'::jsonb) from public.global_order_events e where e.order_id = o.id))
    || case when p_staff then (select jsonb_build_object('customer', p.full_name, 'phone', p.phone) from public.profiles p where p.id = o.user_id) else '{}'::jsonb end
$$;
revoke all on function private.global_log(uuid, text, text), private.global_json(public.global_orders, boolean) from public, anon, authenticated;

/** العميل يرسل الروابط فقط؛ أي سعر يكتبه لا يُستخدم في الحساب */
create or replace function public.global_submit(p_store int, p_items jsonb, p_address uuid, p_note text, p_key uuid) returns uuid
language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := private.require_user(); s public.global_stores; e jsonb; v_items jsonb := '[]'::jsonb; v_url text; v_host text; v_addr jsonb; v_id uuid; v_qty int;
begin
  if not coalesce((private.setting('public_global_enabled', 'true'::jsonb))::text::boolean, true) then raise exception 'الطلبات العالمية متوقفة حاليًا'; end if;
  select id into v_id from public.global_orders where user_id = v_uid and idempotency_key = p_key;
  if v_id is not null then return v_id; end if;
  select * into s from public.global_stores where id = p_store and is_active;
  if not found then raise exception 'اختر متجرًا من القائمة'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 40 then raise exception 'أضف رابط منتج واحد على الأقل'; end if;
  if (select count(*) from public.global_orders where user_id = v_uid and status in ('submitted','quoted')) >= 5 then raise exception 'لديك 5 طلبات بانتظار التسعير أو الموافقة. أكملها أولًا'; end if;
  for e in select * from jsonb_array_elements(p_items) loop
    v_url := trim(coalesce(e->>'url', ''));
    v_host := lower(substring(v_url from '^https://([A-Za-z0-9.-]+)(?:/|\?|#|$)'));
    if char_length(v_url) > 1000 or v_host is null or not exists (select 1 from unnest(s.domains) d where v_host = d or right(v_host, char_length(d) + 1) = '.' || d) then
      raise exception 'الرابط لا يتبع %: %', s.name, left(v_url, 60);
    end if;
    v_qty := coalesce(nullif(e->>'qty', '')::int, 1);
    if v_qty not between 1 and 50 then raise exception 'الكمية من 1 إلى 50'; end if;
    v_items := v_items || jsonb_build_object('url', v_url, 'qty', v_qty, 'details', nullif(left(trim(e->>'details'), 200), ''));
  end loop;
  select jsonb_build_object('recipient_name', a.recipient_name, 'phone', a.phone, 'governorate', g.name_ar, 'city', c.name_ar, 'district', a.district, 'street', a.street, 'details', a.details) into v_addr
  from public.addresses a join public.cities c on c.id = a.city_id join public.governorates g on g.id = c.governorate_id where a.id = p_address and a.user_id = v_uid and a.archived_at is null;
  if v_addr is null then raise exception 'اختر عنوان التوصيل'; end if;
  insert into public.global_orders (idempotency_key, user_id, store_id, items, note, address_snapshot) values (p_key, v_uid, s.id, v_items, nullif(left(trim(p_note), 1000), ''), v_addr) returning id into v_id;
  perform private.global_log(v_id, 'submitted', null);
  return v_id;
end $$;

create or replace function public.global_my_orders(p_order uuid default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_uid uuid := private.require_user();
begin
  return coalesce((select jsonb_agg(private.global_json(o, false) order by o.created_at desc) from (select * from public.global_orders where user_id = v_uid and (p_order is null or id = p_order) order by created_at desc limit 50) o), '[]'::jsonb);
end $$;

/** موافقة العميل على السعر النهائي ثم اختيار طريقة الدفع المسبق */
create or replace function public.global_accept(p_order uuid, p_total numeric, p_channel text) returns void
language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := private.require_user(); o public.global_orders;
begin
  select * into o from public.global_orders where id = p_order and user_id = v_uid for update;
  if not found then raise exception 'الطلب غير موجود' using errcode = 'P0002'; end if;
  if o.status not in ('quoted','awaiting_payment') then raise exception 'لا يوجد سعر بانتظار موافقتك'; end if;
  if o.status = 'quoted' and o.quote_expires_at <= now() then raise exception 'انتهت مدة السعر. اطلب تسعيرًا جديدًا من الدعم'; end if;
  if p_total is distinct from o.total then raise exception 'تغيّر السعر. راجع السعر الجديد ثم وافق'; end if;  -- لا موافقة على سعر لم يره العميل
  if p_channel = 'cod' or not private.payment_method_ok(p_channel) then raise exception 'الطلبات العالمية تُدفع مقدمًا. اختر طريقة تحويل'; end if;
  update public.global_orders set status = 'awaiting_payment', accepted_at = coalesce(accepted_at, now()), payment_channel = p_channel where id = p_order;
  if o.status = 'quoted' then perform private.global_log(p_order, 'awaiting_payment', 'وافق العميل على السعر'); end if;
end $$;

create or replace function private.global_close(o public.global_orders, p_status text, p_reason text) returns void
language plpgsql security definer set search_path to '' as $$
begin
  update public.global_orders set status = p_status, closed_reason = nullif(left(trim(p_reason), 500), '') where id = o.id;
  perform private.global_log(o.id, p_status, p_reason);
  if o.paid_at is not null then
    perform private.post_entry('global_refund_due', o.id, 'إلغاء طلب عالمي ' || o.order_no, jsonb_build_array(
      jsonb_build_object('account', 'customer_deposits', 'debit', o.total), jsonb_build_object('account', 'refunds_payable', 'credit', o.total)));
  end if;
end $$;
revoke all on function private.global_close(public.global_orders, text, text) from public, anon, authenticated;

create or replace function public.global_cancel(p_order uuid, p_reason text default null) returns void
language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := private.require_user(); o public.global_orders;
begin
  select * into o from public.global_orders where id = p_order and user_id = v_uid for update;
  if not found then raise exception 'الطلب غير موجود' using errcode = 'P0002'; end if;
  if o.status not in ('submitted','quoted','awaiting_payment','paid') then raise exception 'لا يمكن الإلغاء بعد شراء المنتجات من المتجر'; end if;
  perform private.global_close(o, 'cancelled', coalesce(nullif(trim(p_reason), ''), 'إلغاء من العميل'));
end $$;

-- ===== الإدارة =====
create or replace function public.admin_global_orders(p_status text default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.is_staff() then raise exception 'لا تملك صلاحية' using errcode = '42501'; end if;
  return jsonb_build_object(
    'counts', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) n from public.global_orders group by 1) c),
    'refunds', (select count(*) from public.global_orders where status in ('cancelled','rejected') and paid_at is not null and refunded_at is null),
    'orders', coalesce((select jsonb_agg(private.global_json(o, true) order by o.created_at desc) from (
      select * from public.global_orders where p_status is null or status = p_status or (p_status = 'refund' and status in ('cancelled','rejected') and paid_at is not null and refunded_at is null)
      order by created_at desc limit 100) o), '[]'::jsonb));
end $$;

create or replace function public.admin_global_quote(p_order uuid, p_currency text, p_foreign numeric, p_rate numeric, p_shipping numeric, p_service numeric, p_other numeric, p_eta_min int, p_eta_max int, p_note text) returns numeric
language plpgsql security definer set search_path to '' as $$
declare o public.global_orders; v_total numeric; v_h int := greatest((private.setting('global_quote_hours', '48'::jsonb))::text::int, 1);
begin
  if not private.is_staff() then raise exception 'لا تملك صلاحية' using errcode = '42501'; end if;
  select * into o from public.global_orders where id = p_order for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if o.status not in ('submitted','quoted') then raise exception 'لا يمكن تغيير السعر بعد موافقة العميل'; end if;
  if coalesce(p_foreign, 0) <= 0 or coalesce(p_rate, 0) <= 0 or least(p_shipping, p_service, p_other) < 0 or coalesce(p_eta_min, 0) < 1 or coalesce(p_eta_max, 0) < p_eta_min then raise exception 'أكمل بيانات التسعير بأرقام صحيحة'; end if;
  v_total := ceil(p_foreign * p_rate + coalesce(p_shipping, 0) + coalesce(p_service, 0) + coalesce(p_other, 0));
  update public.global_orders set status = 'quoted', fx_currency = upper(p_currency), foreign_total = p_foreign, fx_rate = p_rate, shipping_fee = coalesce(p_shipping, 0), service_fee = coalesce(p_service, 0),
    other_fee = coalesce(p_other, 0), total = v_total, eta_min_days = p_eta_min, eta_max_days = p_eta_max, quote_note = nullif(left(trim(p_note), 1000), ''),
    quoted_at = now(), quoted_by = auth.uid(), quote_expires_at = now() + make_interval(hours => v_h) where id = p_order;
  perform private.global_log(p_order, 'quoted', null);
  perform private.notify(o.user_id, 'سعر طلبك ' || o.order_no || ' جاهز', 'راجع السعر النهائي ومدة التوصيل ووافق خلال ' || v_h || ' ساعة.', '/account/global/' || p_order, 'order');
  return v_total;
end $$;

create or replace function public.admin_global_payment(p_order uuid, p_ref text, p_amount numeric) returns void
language plpgsql security definer set search_path to '' as $$
declare o public.global_orders; v_ref text := left(trim(coalesce(p_ref, '')), 120);
begin
  if not private.is_finance() then raise exception 'تأكيد الدفع من صلاحية المالية' using errcode = '42501'; end if;
  select * into o from public.global_orders where id = p_order for update;
  if not found or o.status <> 'awaiting_payment' then raise exception 'الطلب لا ينتظر دفعًا'; end if;
  if v_ref = '' then raise exception 'أدخل رقم مرجع الحوالة'; end if;
  if p_amount is distinct from o.total then raise exception 'المبلغ لا يطابق المستحق (%)', o.total; end if;
  if exists (select 1 from public.order_payments op where op.channel = o.payment_channel and lower(op.ref) = lower(v_ref) and op.status = 'confirmed')
     or exists (select 1 from public.global_orders g where g.payment_channel = o.payment_channel and lower(g.payment_ref) = lower(v_ref)) then raise exception 'رقم المرجع مستخدم في دفعة سابقة'; end if;
  update public.global_orders set status = 'paid', paid_at = now(), paid_by = auth.uid(), payment_ref = v_ref where id = p_order;
  perform private.global_log(p_order, 'paid', null);
  perform private.post_entry('global_paid', p_order, 'دفع طلب عالمي ' || o.order_no, jsonb_build_array(
    jsonb_build_object('account', 'cash', 'debit', o.total), jsonb_build_object('account', 'customer_deposits', 'credit', o.total)));
  perform private.notify(o.user_id, 'تم تأكيد دفع ' || o.order_no, 'سنشتري منتجاتك من المتجر ونحدّثك بكل خطوة.', '/account/global/' || p_order, 'order');
end $$;

create or replace function public.admin_global_status(p_order uuid, p_status text, p_note text default null, p_cost numeric default null, p_tracking text default null) returns void
language plpgsql security definer set search_path to '' as $$
declare o public.global_orders; v_next text;
begin
  if not private.is_staff() then raise exception 'لا تملك صلاحية' using errcode = '42501'; end if;
  select * into o from public.global_orders where id = p_order for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if p_status in ('rejected','cancelled') then
    if o.status not in ('submitted','quoted','awaiting_payment','paid') then raise exception 'لا يمكن الإلغاء بعد الشراء'; end if;
    if char_length(trim(coalesce(p_note, ''))) < 3 then raise exception 'اكتب السبب ليصل للعميل'; end if;
    perform private.global_close(o, p_status, p_note);
  else
    v_next := case o.status when 'paid' then 'purchased' when 'purchased' then 'shipped' when 'shipped' then 'arrived' when 'arrived' then 'delivered' end;
    if v_next is null or p_status <> v_next then raise exception 'انتقال غير مسموح من «%»', private.global_status_label(o.status); end if;
    if p_status = 'purchased' then
      if not private.is_finance() then raise exception 'تسجيل الشراء وكلفته من صلاحية المالية' using errcode = '42501'; end if;
      if coalesce(p_cost, -1) < 0 then raise exception 'أدخل كلفة الشراء الفعلية بالريال'; end if;
      perform private.post_entry('global_purchase', p_order, 'شراء طلب عالمي ' || o.order_no, jsonb_build_array(
        jsonb_build_object('account', 'global_cost', 'debit', p_cost), jsonb_build_object('account', 'cash', 'credit', p_cost)));
    elsif p_status = 'delivered' then
      perform private.post_entry('global_delivered', p_order, 'تسليم طلب عالمي ' || o.order_no, jsonb_build_array(
        jsonb_build_object('account', 'customer_deposits', 'debit', o.total), jsonb_build_object('account', 'global_revenue', 'credit', o.total)));
    end if;
    update public.global_orders set status = p_status, purchase_cost = case when p_status = 'purchased' then p_cost else purchase_cost end,
      tracking = coalesce(nullif(left(trim(p_tracking), 120), ''), tracking) where id = p_order;
    perform private.global_log(p_order, p_status, p_note);
  end if;
  perform private.notify(o.user_id, 'طلبك ' || o.order_no || ': ' || private.global_status_label(p_status), nullif(left(trim(p_note), 200), ''), '/account/global/' || p_order, 'order');
end $$;

create or replace function public.admin_global_refund(p_order uuid, p_ref text) returns void
language plpgsql security definer set search_path to '' as $$
declare o public.global_orders;
begin
  if not private.is_finance() then raise exception 'لا تملك صلاحية' using errcode = '42501'; end if;
  select * into o from public.global_orders where id = p_order for update;
  if not found or o.status not in ('cancelled','rejected') or o.paid_at is null or o.refunded_at is not null then raise exception 'لا يوجد مبلغ لإعادته'; end if;
  if trim(coalesce(p_ref, '')) = '' then raise exception 'أدخل مرجع التحويل'; end if;
  update public.global_orders set refunded_at = now(), refund_ref = left(trim(p_ref), 120) where id = p_order;
  perform private.post_entry('global_refund_paid', p_order, 'إعادة مبلغ ' || o.order_no, jsonb_build_array(
    jsonb_build_object('account', 'refunds_payable', 'debit', o.total), jsonb_build_object('account', 'cash', 'credit', o.total)));
  perform private.notify(o.user_id, 'أُعيد مبلغ طلبك ' || o.order_no, null, '/account/global/' || p_order, 'order');
end $$;

revoke all on function public.global_submit(int, jsonb, uuid, text, uuid), public.global_my_orders(uuid), public.global_accept(uuid, numeric, text), public.global_cancel(uuid, text),
  public.admin_global_orders(text), public.admin_global_quote(uuid, text, numeric, numeric, numeric, numeric, numeric, int, int, text), public.admin_global_payment(uuid, text, numeric),
  public.admin_global_status(uuid, text, text, numeric, text), public.admin_global_refund(uuid, text) from public, anon;
grant execute on function public.global_submit(int, jsonb, uuid, text, uuid), public.global_my_orders(uuid), public.global_accept(uuid, numeric, text), public.global_cancel(uuid, text),
  public.admin_global_orders(text), public.admin_global_quote(uuid, text, numeric, numeric, numeric, numeric, numeric, int, int, text), public.admin_global_payment(uuid, text, numeric),
  public.admin_global_status(uuid, text, text, numeric, text), public.admin_global_refund(uuid, text) to authenticated;

do $$
declare d text := pg_get_functiondef('private.check_request()'::regprocedure); t text := '      (''submit_order_reviews'',  10, interval ''10 minutes''),';
begin
  if position(t in d) = 0 then raise exception 'check_request تغيّرت'; end if;
  execute replace(d, t, t || chr(10) || '      (''global_submit'',         10, interval ''1 hour''),' || chr(10) || '      (''global_accept'',         20, interval ''10 minutes''),');
end $$;
