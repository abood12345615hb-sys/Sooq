-- الاشتراكات بإثبات الدفع، إعلانات المنتج والمتجر، الاستوري حسب الاهتمام، دور المحتوى، روابط الحملات، وحدود الإشعارات (بنود 4 و5 و6 و13 و16)

-- ===== 1) دور المحتوى: الحملات والمحتوى فقط، بلا طلبات ولا أموال ولا بيانات عملاء =====
create or replace function private.is_content() returns boolean
language sql stable security definer set search_path to '' as $$
  select private.is_admin() or (private.has_role('content') and private.mfa_ok())
$$;
revoke all on function private.is_content() from public;
grant execute on function private.is_content() to anon, authenticated;  -- تستدعيها سياسات القراءة
drop policy "read_active" on public.content_blocks;
drop policy "admin_insert" on public.content_blocks;
drop policy "admin_update" on public.content_blocks;
drop policy "admin_delete" on public.content_blocks;
create policy "read_active" on public.content_blocks for select using ((is_active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())) or (select private.is_content()));
create policy "content_insert" on public.content_blocks for insert to authenticated with check ((select private.is_content()));
create policy "content_update" on public.content_blocks for update to authenticated using ((select private.is_content())) with check ((select private.is_content()));
create policy "content_delete" on public.content_blocks for delete to authenticated using ((select private.is_content()));

-- ===== 2) الباقات: باقة خاصة باتفاق متجر واحد، وعدد الإعلانات المضمنة =====
alter table public.subscription_plans add column if not exists store_id uuid references public.stores (id) on delete restrict;
alter table public.subscription_plans add column if not exists contract_note text check (char_length(contract_note) <= 1000);
alter table public.subscription_plans add column if not exists ads_included smallint not null default 0 check (ads_included between 0 and 100);
create index if not exists subscription_plans_store_idx on public.subscription_plans (store_id) where store_id is not null;
drop policy "read_active" on public.subscription_plans;
create policy "read_active" on public.subscription_plans for select using ((is_active and store_id is null) or (store_id is not null and (select private.store_perm(store_id, 'finance'))) or (select private.is_finance()));
insert into public.app_settings (key, value) values ('story_monthly_price', '0'::jsonb), ('marketing_limits', '{"day":1,"week":3}'::jsonb), ('story_interest_weight', '60'::jsonb) on conflict (key) do nothing;

/** التفعيل نفسه للباقة العامة والخاصة؛ يُستدعى بعد اعتماد المالية فقط */
create or replace function private.activate_plan(p_store uuid, pl public.subscription_plans, p_prepaid boolean) returns timestamptz
language plpgsql security definer set search_path to '' as $$
declare v_start timestamptz; v_end timestamptz; v_sub uuid; v_charge uuid;
begin
  if pl.store_id is not null and pl.store_id <> p_store then raise exception 'هذه الباقة خاصة بمتجر آخر'; end if;
  select greatest(now(), coalesce(max(ends_at), now())) into v_start from public.store_subscriptions where store_id = p_store;
  v_end := v_start + make_interval(days => pl.period_days);
  insert into public.store_subscriptions (store_id, plan_id, starts_at, ends_at, created_by) values (p_store, pl.id, v_start, v_end, auth.uid()) returning id into v_sub;
  v_charge := private.add_store_charge(p_store, 'subscription', pl.price, coalesce(p_prepaid, false), v_sub, 'اشتراك ' || pl.name);
  update public.store_subscriptions set charge_id = v_charge where id = v_sub;
  if pl.commission_rate is not null then update public.stores set commission_rate = pl.commission_rate where id = p_store; end if;
  if pl.story_included then
    insert into public.store_story_plans (store_id, starts_at, ends_at, days, note, granted_by) values (p_store, v_start, v_end, least(pl.period_days, 366), 'ضمن باقة ' || pl.name, auth.uid());
  end if;
  return v_end;
end $$;
revoke all on function private.activate_plan(uuid, public.subscription_plans, boolean) from public, anon, authenticated;
create or replace function public.admin_subscribe_store(p_store uuid, p_plan integer, p_prepaid boolean) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare pl public.subscription_plans;
begin
  if not private.is_finance() then raise exception 'لا تملك صلاحية' using errcode = '42501'; end if;
  select * into pl from public.subscription_plans where id = p_plan and is_active;
  if not found then raise exception 'الباقة غير متاحة'; end if;
  return jsonb_build_object('ends_at', private.activate_plan(p_store, pl, p_prepaid));
end $$;

/** اشتراك باتفاق: سعر ومدة وعمولة لمتجر واحد. يظهر للتاجر ليدفعه، أو يُفعَّل فورًا */
create or replace function public.admin_custom_plan(p_store uuid, p_price numeric, p_days int, p_commission numeric, p_ads int, p_story boolean, p_note text, p_activate boolean, p_prepaid boolean) returns int
language plpgsql security definer set search_path to '' as $$
declare pl public.subscription_plans; v_name text;
begin
  if not private.is_finance() then raise exception 'لا تملك صلاحية' using errcode = '42501'; end if;
  select name into v_name from public.stores where id = p_store;
  if v_name is null then raise exception 'المتجر غير موجود'; end if;
  if coalesce(p_price, -1) < 0 or coalesce(p_days, 0) not between 1 and 366 or (p_commission is not null and p_commission not between 0 and 50) then raise exception 'راجع السعر والمدة والعمولة'; end if;
  update public.subscription_plans set is_active = false where store_id = p_store and is_active;  -- اتفاق واحد ساري لكل متجر
  insert into public.subscription_plans (name, price, period_days, commission_rate, story_included, ads_included, features, is_active, store_id, contract_note)
  values (left('اتفاق ' || v_name, 60), p_price, p_days, p_commission, coalesce(p_story, false), coalesce(p_ads, 0), '[]'::jsonb, true, p_store, nullif(left(trim(p_note), 1000), '')) returning * into pl;
  if p_activate then perform private.activate_plan(p_store, pl, p_prepaid);
  else perform private.notify_store(p_store, 'عرض اشتراك خاص بمتجرك', 'السعر ' || p_price || ' ر.ي لمدة ' || p_days || ' يومًا. راجعه وأرسل إثبات الدفع.', '/merchant/subscription'); end if;
  return pl.id;
end $$;
create or replace function public.admin_plan_ads(p_plan int, p_ads int) returns void
language plpgsql security definer set search_path to '' as $$
begin
  perform private.require_admin();
  update public.subscription_plans set ads_included = p_ads where id = p_plan;
end $$;

-- ===== 3) الإعلانات: منتج أو متجر، داخل المنصة أو مع حسابات التواصل =====
alter table public.ad_packages add column if not exists target text not null default 'product' check (target in ('product', 'store'));
alter table public.ad_packages add column if not exists social boolean not null default false;
alter table public.ad_campaigns alter column product_id drop not null;
alter table public.ad_campaigns alter column package_id drop not null;
alter table public.ad_campaigns add column if not exists target text not null default 'product' check (target in ('product', 'store'));
alter table public.ad_campaigns add column if not exists headline text check (char_length(headline) <= 60);
alter table public.ad_campaigns add column if not exists body text check (char_length(body) <= 120);
alter table public.ad_campaigns add column if not exists social boolean not null default false;
alter table public.ad_campaigns add column if not exists subscription_id uuid references public.store_subscriptions (id) on delete restrict;
create index if not exists ad_campaigns_subscription_idx on public.ad_campaigns (subscription_id) where subscription_id is not null;
alter table public.ad_campaigns drop constraint ad_campaigns_status_check;
alter table public.ad_campaigns add constraint ad_campaigns_status_check check (status in ('requested','review','active','rejected','ended','cancelled'));
alter table public.ad_campaigns add constraint ad_campaigns_target_check2 check ((target = 'store') = (product_id is null) and (package_id is not null or subscription_id is not null));
insert into public.ad_packages (name, placement, days, price, is_active, target, social) values
  ('بنر متجرك في الرئيسية — أسبوع', 'home', 7, 12000, false, 'store', false), ('بنر منتجك في الرئيسية — أسبوع', 'home', 7, 10000, false, 'product', false),
  ('بنر المنتج مع حسابات سوقي — أسبوع', 'home', 7, 25000, false, 'product', true);  -- متوقفة حتى تعتمد الإدارة أسعارها

create or replace function public.admin_save_ad_package(p_id int, p_name text, p_placement text, p_target text, p_social boolean, p_days int, p_price numeric, p_active boolean) returns int
language plpgsql security definer set search_path to '' as $$
declare v_id int;
begin
  perform private.require_admin();
  if p_placement not in ('feed','home') then raise exception 'مكان العرض غير صالح'; end if;
  if p_target = 'store' and p_placement <> 'home' then raise exception 'إعلان المتجر يظهر بنرًا في الرئيسية فقط'; end if;
  if p_id is null then
    insert into public.ad_packages (name, placement, target, social, days, price, is_active) values (trim(p_name), p_placement, p_target, coalesce(p_social, false), p_days, p_price, coalesce(p_active, true)) returning id into v_id;
  else
    update public.ad_packages set name = trim(p_name), placement = p_placement, target = p_target, social = coalesce(p_social, false), days = p_days, price = p_price, is_active = coalesce(p_active, true) where id = p_id returning id into v_id;
  end if;
  return v_id;
end $$;

create or replace function public.merchant_create_ad(p_store uuid, p_package int, p_product uuid, p_headline text, p_body text) returns uuid
language plpgsql security definer set search_path to '' as $$
declare pk public.ad_packages; v_id uuid;
begin
  if not private.store_perm(p_store, 'products') then raise exception 'لا تملك صلاحية' using errcode = '42501'; end if;
  if (select status from public.stores where id = p_store) <> 'active' then raise exception 'المتجر غير نشط'; end if;
  select * into pk from public.ad_packages where id = p_package and is_active;
  if not found then raise exception 'الباقة غير متاحة'; end if;
  if pk.target = 'product' then
    if p_product is null or not exists (select 1 from public.seller_offers so join public.product_variants pv on pv.id = so.variant_id join public.products p on p.id = pv.product_id
        where so.store_id = p_store and pv.product_id = p_product and so.status = 'active' and p.status = 'active') then raise exception 'المنتج غير متاح في متجرك'; end if;
    if exists (select 1 from public.ad_campaigns where store_id = p_store and product_id = p_product and placement = pk.placement and status in ('requested','review','active')) then raise exception 'يوجد إعلان قائم لهذا المنتج'; end if;
  elsif exists (select 1 from public.ad_campaigns where store_id = p_store and target = 'store' and status in ('requested','review','active')) then raise exception 'يوجد إعلان قائم لمتجرك'; end if;
  -- الخصم في النص يجب أن يكون حقيقيًا: لا نسب ولا أسعار مكتوبة يدويًا، السعر الفعلي يظهر من المنتج
  if coalesce(p_headline, '') || coalesce(p_body, '') ~ '[0-9٠-٩]+\s*(%|٪|ر\.?ي|ريال)' then raise exception 'لا تكتب سعرًا أو نسبة خصم في النص؛ السعر الحقيقي يظهر تلقائيًا'; end if;
  insert into public.ad_campaigns (store_id, product_id, package_id, placement, target, social, headline, body, status, created_by)
  values (p_store, case when pk.target = 'product' then p_product end, pk.id, pk.placement, pk.target, pk.social, nullif(left(trim(p_headline), 60), ''), nullif(left(trim(p_body), 120), ''), case when pk.price > 0 then 'requested' else 'review' end, auth.uid()) returning id into v_id;
  return v_id;
end $$;
create or replace function public.merchant_cancel_ad(p_ad uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare a public.ad_campaigns;
begin
  select * into a from public.ad_campaigns where id = p_ad for update;
  if a.id is null or not private.store_perm(a.store_id, 'products') then raise exception 'الإعلان غير موجود' using errcode = 'P0002'; end if;
  if a.status <> 'requested' then raise exception 'لا يمكن إلغاء الإعلان بعد إرسال الدفع'; end if;
  update public.ad_campaigns set status = 'cancelled' where id = p_ad;
end $$;
drop function public.merchant_request_ad(uuid, uuid, integer);

/** بنرات ممولة للرئيسية: النص والصورة من بيانات المنتج أو المتجر الحقيقية */
create or replace function public.get_sponsored_banners() returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select jsonb_build_object('campaign_id', a.id, 'id', 'ad-' || a.id, 'title', coalesce(a.headline, p.name, s.name), 'subtitle', coalesce(a.body, case when a.target = 'store' then left(s.description, 120) end),
      'link', case when a.target = 'store' then '/s/' || s.slug else '/p/' || p.slug end, 'theme', (array['teal','ink','violet','orange'])[1 + abs(hashtext(a.id::text)) % 4], 'ends_at', null, 'price', o.price,
      'image_url', case when a.target = 'store' then coalesce(s.cover_url, s.logo_url) else (select url from public.product_images i where i.product_id = p.id order by sort limit 1) end) x
    from public.ad_campaigns a join public.stores s on s.id = a.store_id and s.status = 'active'
    left join public.products p on p.id = a.product_id
    left join lateral (select min(so.price - private.offer_discount(so.id, so.store_id, so.price)) price from public.seller_offers so join public.product_variants pv on pv.id = so.variant_id join public.inventory_levels il on il.offer_id = so.id
                       where pv.product_id = a.product_id and so.store_id = a.store_id and so.status = 'active' and il.qty_available > 0) o on true
    where a.status = 'active' and a.placement = 'home' and now() between a.starts_at and a.ends_at and (a.target = 'store' or (p.status = 'active' and o.price is not null))
    order by random() limit 5) t
$$;

-- ===== 4) طلبات الدفع: باقة أو استوري أو إعلان، بإثبات خاص لا يراه إلا المتجر والمالية =====
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('payment-proofs', 'payment-proofs', false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf']) on conflict (id) do nothing;
create policy "store uploads payment proofs" on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-proofs' and private.uuid_or_null((storage.foldername(name))[1]) is not null and private.is_store_manager(private.uuid_or_null((storage.foldername(name))[1])));
create policy "store or finance reads payment proofs" on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and ((private.uuid_or_null((storage.foldername(name))[1]) is not null and private.is_store_manager(private.uuid_or_null((storage.foldername(name))[1]))) or private.is_finance()));
create table public.store_requests (
  id          uuid primary key default gen_random_uuid(),
  store_id    uuid not null references public.stores (id) on delete restrict,
  kind        text not null check (kind in ('plan','story','ad')),
  plan_id     int references public.subscription_plans (id) on delete restrict,
  ad_id       uuid references public.ad_campaigns (id) on delete restrict,
  amount      numeric(14,2) not null check (amount > 0),  -- يحسبها الخادم من السعر المعتمد وقت الإرسال
  channel     text not null check (channel ~ '^[a-z_]{2,20}$'),
  ref         text not null check (char_length(ref) between 3 and 120),
  proof_path  text check (proof_path is null or proof_path like store_id::text || '/%'),
  status      text not null default 'submitted' check (status in ('submitted','approved','rejected','cancelled')),
  note        text check (char_length(note) <= 500),
  created_by  uuid references public.profiles (id) on delete set null,
  reviewed_by uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(), reviewed_at timestamptz,
  check ((kind = 'plan') = (plan_id is not null) and (kind = 'ad') = (ad_id is not null))
);
create unique index store_requests_ref_idx on public.store_requests (channel, lower(ref)) where status in ('submitted','approved');  -- الإثبات لا يُستخدم مرتين
create unique index store_requests_open_idx on public.store_requests (store_id, kind) where status = 'submitted' and kind <> 'ad';
create unique index store_requests_open_ad_idx on public.store_requests (ad_id) where status = 'submitted' and kind = 'ad';
create index store_requests_store_idx on public.store_requests (store_id, created_at desc);
create index store_requests_status_idx on public.store_requests (status, created_at);
create index store_requests_plan_idx on public.store_requests (plan_id);
create index store_requests_created_by_idx on public.store_requests (created_by);
create index store_requests_reviewed_by_idx on public.store_requests (reviewed_by);
alter table public.store_requests enable row level security;
revoke all on public.store_requests from anon, authenticated;
grant select on public.store_requests to authenticated;
create policy "requests read" on public.store_requests for select to authenticated using ((select private.store_perm(store_id, 'finance')) or (select private.is_finance()));
create trigger trg_store_requests_audit after insert or update or delete on public.store_requests for each row execute function private.audit_row();
create trigger trg_subscription_plans_audit after insert or update or delete on public.subscription_plans for each row execute function private.audit_row();
create trigger trg_ad_packages_audit after insert or update or delete on public.ad_packages for each row execute function private.audit_row();

create or replace function public.merchant_subscription(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_sub record;
begin
  if not private.store_perm(p_store, 'finance') then raise exception 'لا تملك صلاحية المالية في هذا المتجر' using errcode = '42501'; end if;
  select ss.id, ss.starts_at, ss.ends_at, p.name, p.price, p.period_days, p.ads_included, p.story_included, p.contract_note into v_sub
  from public.store_subscriptions ss join public.subscription_plans p on p.id = ss.plan_id where ss.store_id = p_store and now() between ss.starts_at and ss.ends_at order by ss.starts_at limit 1;
  return jsonb_build_object(
    'commission', (select commission_rate from public.stores where id = p_store), 'commission_base', private.setting('commission_base', '"discounted"'::jsonb) #>> '{}',
    'current', case when v_sub.id is not null then to_jsonb(v_sub) || jsonb_build_object('ads_used', (select count(*) from public.ad_campaigns where subscription_id = v_sub.id),
                 'paid_until', (select max(ends_at) from public.store_subscriptions where store_id = p_store)) end,
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'price', price, 'days', period_days, 'commission', commission_rate, 'max_products', max_products, 'story', story_included,
               'ads', ads_included, 'features', features, 'custom', store_id is not null, 'note', contract_note) order by (store_id is null), price) from public.subscription_plans where is_active and (store_id is null or store_id = p_store)), '[]'::jsonb),
    'story', jsonb_build_object('price', (private.setting('story_monthly_price', '0'::jsonb))::text::numeric, 'ends_at', private.story_plan_end(p_store)),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'title', coalesce((select name from public.subscription_plans where id = r.plan_id), case r.kind when 'story' then 'اشتراك الاستوري — 30 يومًا' else 'إعلان' end),
               'amount', r.amount, 'channel', r.channel, 'ref', r.ref, 'status', r.status, 'note', r.note, 'at', r.created_at) order by r.created_at desc) from (select * from public.store_requests where store_id = p_store order by created_at desc limit 30) r), '[]'::jsonb));
end $$;

create or replace function public.merchant_submit_payment(p_store uuid, p_kind text, p_plan int, p_ad uuid, p_channel text, p_ref text, p_proof text, p_expected numeric) returns uuid
language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := private.require_user(); v_amount numeric; a public.ad_campaigns; v_id uuid; v_ref text := left(trim(coalesce(p_ref, '')), 120);
begin
  if not private.store_perm(p_store, 'finance') then raise exception 'لا تملك صلاحية المالية في هذا المتجر' using errcode = '42501'; end if;
  if p_kind = 'plan' then select price into v_amount from public.subscription_plans where id = p_plan and is_active and (store_id is null or store_id = p_store);
  elsif p_kind = 'story' then v_amount := (private.setting('story_monthly_price', '0'::jsonb))::text::numeric;
    if (select status from public.stores where id = p_store) <> 'active' then raise exception 'المتجر غير نشط'; end if;
  elsif p_kind = 'ad' then
    select * into a from public.ad_campaigns where id = p_ad and store_id = p_store for update;
    if a.id is null or a.status <> 'requested' then raise exception 'هذا الإعلان لا ينتظر دفعًا'; end if;
    select price into v_amount from public.ad_packages where id = a.package_id;
  else raise exception 'نوع الطلب غير صالح'; end if;
  if coalesce(v_amount, 0) <= 0 then raise exception 'السعر غير متاح حاليًا'; end if;
  if p_expected is distinct from v_amount then raise exception 'تغيّر السعر إلى % ر.ي. راجعه ثم أعد الإرسال', v_amount; end if;
  if p_channel = 'cod' or not private.payment_method_ok(p_channel) then raise exception 'اختر طريقة التحويل'; end if;
  if char_length(v_ref) < 3 then raise exception 'اكتب رقم مرجع الحوالة'; end if;
  if p_proof is not null and (p_proof not like p_store::text || '/%' or not exists (select 1 from storage.objects where bucket_id = 'payment-proofs' and name = p_proof)) then raise exception 'صورة الإثبات غير صالحة'; end if;
  if exists (select 1 from public.order_payments where channel = p_channel and lower(ref) = lower(v_ref) and status = 'confirmed') then raise exception 'رقم المرجع مستخدم في دفعة سابقة'; end if;
  begin
    insert into public.store_requests (store_id, kind, plan_id, ad_id, amount, channel, ref, proof_path, created_by)
    values (p_store, p_kind, case when p_kind = 'plan' then p_plan end, case when p_kind = 'ad' then p_ad end, v_amount, p_channel, v_ref, p_proof, v_uid) returning id into v_id;
  exception when unique_violation then raise exception 'لديك طلب بانتظار المراجعة، أو رقم المرجع مستخدم من قبل'; end;
  if p_kind = 'ad' then update public.ad_campaigns set status = 'review' where id = p_ad; end if;
  insert into public.notifications (user_id, title, body, link, kind) select ur.user_id, 'إثبات دفع من متجر', (select name from public.stores where id = p_store) || ' — ' || v_amount || ' ر.ي', '/admin/requests', 'admin'
  from public.user_roles ur where ur.role in ('super_admin','admin','finance');
  return v_id;
end $$;

create or replace function public.admin_store_requests(p_status text default 'submitted') returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.is_finance() then raise exception 'لا تملك صلاحية' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'store', s.name, 'store_status', s.status, 'amount', r.amount, 'channel', r.channel, 'ref', r.ref, 'proof', r.proof_path, 'status', r.status, 'note', r.note, 'at', r.created_at,
      'title', coalesce((select name from public.subscription_plans where id = r.plan_id), (select coalesce(a.headline, p.name, 'إعلان المتجر') from public.ad_campaigns a left join public.products p on p.id = a.product_id where a.id = r.ad_id), 'اشتراك الاستوري — 30 يومًا')) order by r.created_at desc)
    from (select * from public.store_requests where p_status = 'all' or status = p_status order by created_at desc limit 200) r join public.stores s on s.id = r.store_id), '[]'::jsonb);
end $$;

create or replace function private.start_ad(a public.ad_campaigns, p_charge uuid) returns void
language sql security definer set search_path to '' as $$
  update public.ad_campaigns set status = 'active', starts_at = now(), ends_at = now() + make_interval(days => (select days from public.ad_packages where id = a.package_id)), charge_id = p_charge, reviewed_by = auth.uid(), note = null where id = a.id
$$;
revoke all on function private.start_ad(public.ad_campaigns, uuid) from public, anon, authenticated;

create or replace function public.admin_review_request(p_id uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path to '' as $$
declare r public.store_requests; pl public.subscription_plans; a public.ad_campaigns; v_start timestamptz; v_charge uuid; v_link text;
begin
  if not private.is_finance() then raise exception 'لا تملك صلاحية' using errcode = '42501'; end if;
  select * into r from public.store_requests where id = p_id for update;
  if not found or r.status <> 'submitted' then raise exception 'رُوجع هذا الطلب من قبل'; end if;
  if r.created_by = auth.uid() and not private.is_super_admin() then raise exception 'لا يراجع الطلب من أرسله'; end if;
  v_link := case r.kind when 'ad' then '/merchant/ads' when 'story' then '/merchant/stories' else '/merchant/subscription' end;
  if not p_approve then
    if char_length(trim(coalesce(p_note, ''))) < 3 then raise exception 'اكتب سبب الرفض ليصل للتاجر'; end if;
    update public.store_requests set status = 'rejected', note = left(trim(p_note), 500), reviewed_by = auth.uid(), reviewed_at = now() where id = p_id;
    if r.kind = 'ad' then update public.ad_campaigns set status = 'requested', note = left(trim(p_note), 200) where id = r.ad_id and status = 'review'; end if;
    perform private.notify_store(r.store_id, 'لم يُعتمد الدفع', left(trim(p_note), 200), v_link);
    return;
  end if;
  if r.kind = 'plan' then
    select * into pl from public.subscription_plans where id = r.plan_id;
    if pl.price <> r.amount then raise exception 'تغيّر سعر الباقة بعد إرسال الطلب (دفع التاجر %)', r.amount; end if;
    perform private.activate_plan(r.store_id, pl, true);
  elsif r.kind = 'story' then
    v_start := greatest(now(), coalesce(private.story_plan_end(r.store_id), now()));
    insert into public.store_story_plans (store_id, starts_at, ends_at, days, note, granted_by) values (r.store_id, v_start, v_start + interval '30 days', 30, 'بإثبات دفع', auth.uid());
    perform private.add_store_charge(r.store_id, 'story', r.amount, true, r.id, 'اشتراك الاستوري 30 يومًا');
  else
    select * into a from public.ad_campaigns where id = r.ad_id for update;
    if a.status <> 'review' then raise exception 'حالة الإعلان تغيّرت'; end if;
    v_charge := private.add_store_charge(r.store_id, 'ad', r.amount, true, a.id, 'إعلان: ' || coalesce((select name from public.ad_packages where id = a.package_id), ''));
    perform private.start_ad(a, v_charge);
  end if;
  update public.store_requests set status = 'approved', note = nullif(left(trim(p_note), 500), ''), reviewed_by = auth.uid(), reviewed_at = now() where id = p_id;
  perform private.notify_store(r.store_id, case r.kind when 'ad' then 'بدأ إعلانك' when 'story' then 'تم تفعيل الاستوري' else 'تم تفعيل باقتك' end, null, v_link);
end $$;

/** مراجعة إعلان بلا إثبات دفع: مجاني، أو تُخصم رسومه من التسوية باتفاق */
create or replace function public.admin_review_ad(p_id uuid, p_approve boolean, p_prepaid boolean default false, p_note text default null) returns void
language plpgsql security definer set search_path to '' as $$
declare a public.ad_campaigns; pk public.ad_packages; v_charge uuid;
begin
  perform private.require_admin();
  select * into a from public.ad_campaigns where id = p_id for update;
  if not found or a.status not in ('requested','review') then raise exception 'الطلب غير قابل للمراجعة'; end if;
  if exists (select 1 from public.store_requests where ad_id = a.id and status = 'submitted') then raise exception 'لهذا الإعلان إثبات دفع. راجعه من «طلبات الدفع»'; end if;
  select * into pk from public.ad_packages where id = a.package_id;
  if p_approve then
    v_charge := private.add_store_charge(a.store_id, 'ad', pk.price, coalesce(p_prepaid, false), a.id, 'إعلان: ' || pk.name);
    perform private.start_ad(a, v_charge);
    perform private.notify_store(a.store_id, 'بدأ إعلانك', pk.name, '/merchant/ads');
  else
    update public.ad_campaigns set status = 'rejected', reviewed_by = auth.uid(), note = left(coalesce(p_note, 'مرفوض'), 200) where id = p_id;
    perform private.notify_store(a.store_id, 'لم يُعتمد إعلانك', coalesce(p_note, ''), '/merchant/ads');
  end if;
end $$;

/** إعلانات الباقة: تختار المنصة منتجًا متاحًا لم يُعلن عنه مؤخرًا، واحدًا تلو الآخر لسبعة أيام */
create or replace function private.rotate_plan_ads() returns int
language plpgsql security definer set search_path to '' as $$
declare r record; v_product uuid; v_n int := 0;
begin
  for r in select ss.id, ss.store_id, ss.ends_at from public.store_subscriptions ss join public.subscription_plans p on p.id = ss.plan_id join public.stores s on s.id = ss.store_id and s.status = 'active'
           where now() between ss.starts_at and ss.ends_at and p.ads_included > (select count(*) from public.ad_campaigns c where c.subscription_id = ss.id)
             and not exists (select 1 from public.ad_campaigns c where c.subscription_id = ss.id and c.status = 'active') loop
    select p.id into v_product from public.products p
    where p.status = 'active' and exists (select 1 from public.product_images i where i.product_id = p.id)
      and exists (select 1 from public.seller_offers so join public.product_variants pv on pv.id = so.variant_id join public.inventory_levels il on il.offer_id = so.id
                  where pv.product_id = p.id and so.store_id = r.store_id and so.status = 'active' and il.qty_available > 0)
      and not exists (select 1 from public.ad_campaigns c where c.product_id = p.id and c.store_id = r.store_id and c.status in ('requested','review','active'))
    order by (select max(c.created_at) from public.ad_campaigns c where c.product_id = p.id and c.store_id = r.store_id) nulls first, p.rating_avg desc, p.created_at desc limit 1;
    if v_product is null then continue; end if;
    insert into public.ad_campaigns (store_id, product_id, placement, target, status, starts_at, ends_at, subscription_id) values (r.store_id, v_product, 'feed', 'product', 'active', now(), now() + interval '7 days', r.id);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function private.rotate_plan_ads() from public, anon, authenticated;
create or replace function private.end_ads() returns integer
language plpgsql security definer set search_path to '' as $$
declare v_n int;
begin
  update public.ad_campaigns set status = 'ended' where status = 'active' and ends_at < now();
  get diagnostics v_n = row_count;
  perform private.rotate_plan_ads();
  return v_n;
end $$;

-- ===== 5) الاستوري: من منتج مباشرة، عنوان وزر إجراء، وترتيب حسب الاهتمام =====
alter table public.stories add column if not exists title text check (char_length(title) <= 60);
alter table public.stories add column if not exists cta text not null default 'auto' check (cta in ('auto','store','product','cart'));
alter table public.stories add column if not exists text_pos text not null default 'bottom' check (text_pos in ('top','middle','bottom'));
alter table public.profiles add column if not exists personalize boolean not null default true;
alter table public.profiles add column if not exists marketing_ok boolean not null default true;
create or replace function private.valid_story_url(u text) returns boolean language sql immutable set search_path to '' as $$
  select u ~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/(stories|product-images)/[0-9a-f-]{36}/[A-Za-z0-9_.-]{1,80}$'
      or u ~ '^https://images\.unsplash\.com/[A-Za-z0-9/_.?=&%-]+$'
$$;
create or replace function public.merchant_publish_story(p_store uuid, p_media_url text, p_media_path text, p_media_type text, p_title text, p_caption text, p_product uuid, p_cta text, p_text_pos text, p_hours int, p_duration_ms int default 5000) returns uuid
language plpgsql security definer set search_path to '' as $$
declare v_id uuid; v_url text := p_media_url;
begin
  if p_cta in ('product','cart') and p_product is null then raise exception 'اختر المنتج أولًا'; end if;
  if p_product is not null and not exists (select 1 from public.seller_offers so join public.product_variants v on v.id = so.variant_id join public.products p on p.id = v.product_id join public.inventory_levels il on il.offer_id = so.id
       where so.store_id = p_store and v.product_id = p_product and so.status = 'active' and p.status = 'active' and il.qty_available > 0) then raise exception 'المنتج ليس من متجرك أو غير متاح للبيع الآن'; end if;
  if p_media_path is not null then
    v_id := public.merchant_add_story(p_store, p_media_url, p_media_path, p_media_type, p_caption, p_product, p_hours, p_duration_ms);
  else
    -- صورة المنتج نفسها، يحددها الخادم لا المتصفح
    if not private.store_perm(p_store, 'stories') then raise exception 'لا تملك صلاحية إدارة الاستوري' using errcode = '42501'; end if;
    if (select status from public.stores where id = p_store) is distinct from 'active' then raise exception 'المتجر غير نشط'; end if;
    if not private.story_plan_active(p_store) then raise exception 'اشتراك الاستوري غير ساري' using errcode = '42501'; end if;
    if p_product is null then raise exception 'اختر صورة أو منتجًا'; end if;
    if p_hours not in (24, 72, 168) then raise exception 'مدة عرض غير صالحة'; end if;
    select url into v_url from public.product_images where product_id = p_product and (p_media_url is null or url = p_media_url) order by sort limit 1;
    if v_url is null then raise exception 'لا توجد صورة لهذا المنتج'; end if;
    if (select count(*) from public.stories where store_id = p_store and expires_at > now()) >= 15 then raise exception 'وصلت للحد الأقصى (15 حالة نشطة). احذف حالة قديمة أولًا'; end if;
    if (select count(*) from public.stories where store_id = p_store and created_at > now() - interval '24 hours') >= 30 then raise exception 'نشرت حالات كثيرة اليوم، حاول لاحقًا'; end if;
    insert into public.stories (store_id, media_url, media_type, caption, product_id, created_by, expires_at)
    values (p_store, v_url, 'image', nullif(left(trim(p_caption), 200), ''), p_product, auth.uid(), now() + make_interval(hours => p_hours)) returning id into v_id;
  end if;
  update public.stories set title = nullif(left(trim(p_title), 60), ''), cta = coalesce(p_cta, 'auto'), text_pos = coalesce(p_text_pos, 'bottom') where id = v_id;
  return v_id;
end $$;

/** اهتمام المستخدم بالأقسام خلال 30 يومًا. حساب داخلي لا يصل للمتاجر ولا للمتصفح */
create or replace function private.my_interests() returns table (category_id int, score numeric)
language sql stable security definer set search_path to '' as $$
  select p.category_id, sum(case e.event when 'purchase' then 5 when 'cart' then 3 when 'wishlist' then 2 else 1 end)::numeric
  from public.activity_events e join public.products p on p.id = e.product_id
  where e.user_id = auth.uid() and e.created_at > now() - interval '30 days' and coalesce((select personalize from public.profiles where id = auth.uid()), false) group by 1
$$;
revoke all on function private.my_interests() from public, anon, authenticated;
do $$
declare d text := pg_get_functiondef('public.get_story_feed()'::regprocedure);
begin
  if position('st.duration_ms, st.created_at, st.product_id,' in d) = 0 or position('''duration_ms'', l.duration_ms,' in d) = 0 or position('''product'', (select jsonb_build_object(''slug'', p.slug, ''name'', p.name)' in d) = 0
     or position('  with live as (' in d) = 0 or position('order by g.all_seen, g.latest desc)' in d) = 0 or position('order by all_seen, latest desc limit 60) g' in d) = 0 or position('bool_and(l.seen) as all_seen,' in d) = 0 then raise exception 'get_story_feed تغيّرت'; end if;
  d := replace(d, '  with live as (', '  with mine as materialized (select m.category_id, m.score / nullif(max(m.score) over (), 0) as s from private.my_interests() m), live as (');
  d := replace(d, 'st.duration_ms, st.created_at, st.product_id,', 'st.duration_ms, st.created_at, st.product_id, st.title, st.cta, st.text_pos,
           coalesce((select max(m.s) from mine m where m.category_id = (select p0.category_id from public.products p0 where p0.id = st.product_id)
              or (st.product_id is null and m.category_id in (select p1.category_id from public.seller_offers o1 join public.product_variants v1 on v1.id = o1.variant_id join public.products p1 on p1.id = v1.product_id where o1.store_id = st.store_id and o1.status = ''active''))), 0) as affinity,');
  d := replace(d, '''duration_ms'', l.duration_ms,', '''duration_ms'', l.duration_ms, ''title'', l.title, ''cta'', l.cta, ''text_pos'', l.text_pos,');
  d := replace(d, '''product'', (select jsonb_build_object(''slug'', p.slug, ''name'', p.name)', '''product'', (select jsonb_build_object(''slug'', p.slug, ''name'', p.name, ''offer_id'', (select so.id from public.seller_offers so join public.product_variants pv on pv.id = so.variant_id join public.inventory_levels il on il.offer_id = so.id
                       where pv.product_id = p.id and so.store_id = l.store_id and so.status = ''active'' and il.qty_available > 0 order by so.price limit 1),
                       ''price'', (select so.price - private.offer_discount(so.id, so.store_id, so.price) from public.seller_offers so join public.product_variants pv on pv.id = so.variant_id join public.inventory_levels il on il.offer_id = so.id
                       where pv.product_id = p.id and so.store_id = l.store_id and so.status = ''active'' and il.qty_available > 0 order by so.price limit 1),
                       ''image'', (select i.url from public.product_images i where i.product_id = p.id order by i.sort limit 1))');
  d := replace(d, 'bool_and(l.seen) as all_seen,', 'bool_and(l.seen) as all_seen, max(l.affinity) as affinity,');
  -- وزن الاهتمام تضبطه الإدارة (0 = الأحدث فقط). الباقي للحداثة، فلا يرى العميل نوعًا واحدًا
  d := replace(d, 'order by g.all_seen, g.latest desc)', 'order by g.all_seen, g.rank desc)');
  d := replace(d, '(select * from grouped order by all_seen, latest desc limit 60) g', '(select grouped.*, w.k * affinity + (1 - w.k) * (1 - least(extract(epoch from now() - latest) / 604800, 1)) as rank
        from grouped cross join (select least(greatest((private.setting(''story_interest_weight'', ''60''::jsonb))::text::numeric, 0), 90) / 100 as k) w order by all_seen, rank desc limit 60) g');
  execute d;
end $$;

-- ===== 6) الإشعارات: شرائح وحدود وإيقاف من العميل =====
alter table public.broadcasts add column if not exists param text;
alter table public.broadcasts add column if not exists skipped int not null default 0;
alter table public.broadcasts drop constraint broadcasts_audience_check;
alter table public.broadcasts add constraint broadcasts_audience_check check (audience in ('all','customers','merchants','user','store','interest','buyers','inactive','governorate'));
create or replace function private.segment_recipients(p_audience text, p_user uuid, p_store uuid, p_param text) returns table (user_id uuid)
language sql stable security definer set search_path to '' as $$
  select r.user_id from private.broadcast_recipients(p_audience, p_user, p_store) r where p_audience in ('all','customers','merchants','user','store')
  union
  select p.id from public.profiles p where p.status = 'active' and case p_audience
    when 'interest' then p.personalize and exists (select 1 from public.activity_events e join public.products pr on pr.id = e.product_id join public.categories c on c.id = pr.category_id
        where e.user_id = p.id and e.created_at > now() - interval '60 days' and p_param in (c.slug, (select slug from public.categories where id = c.parent_id)))
    when 'buyers' then exists (select 1 from public.orders o where o.user_id = p.id and o.status not in ('cancelled','expired') and o.created_at > now() - interval '90 days')
    when 'inactive' then p.created_at < now() - interval '30 days' and not exists (select 1 from public.orders o where o.user_id = p.id and o.created_at > now() - interval '60 days')
    when 'governorate' then exists (select 1 from public.addresses a join public.cities c on c.id = a.city_id where a.user_id = p.id and a.archived_at is null and c.governorate_id::text = p_param)
    else false end
$$;
/** يحترم إيقاف العميل للعروض، والحد اليومي والأسبوعي */
create or replace function private.marketing_allowed(p_user uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select (select marketing_ok from public.profiles where id = p_user)
     and (select count(*) filter (where n.created_at > now() - interval '1 day') < coalesce((l.v->>'day')::int, 1) and count(*) < coalesce((l.v->>'week')::int, 3)
          from public.notifications n where n.user_id = p_user and n.kind = 'broadcast' and n.created_at > now() - interval '7 days')
  from (select private.setting('marketing_limits', '{"day":1,"week":3}'::jsonb) v) l
$$;
revoke all on function private.segment_recipients(text, uuid, uuid, text), private.marketing_allowed(uuid) from public, anon, authenticated;
drop function public.admin_broadcast_count(text, uuid, uuid);
create or replace function public.admin_broadcast_count(p_audience text, p_user uuid default null, p_store uuid default null, p_param text default null) returns integer
language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.is_content() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  return (select count(*) from private.segment_recipients(p_audience, p_user, p_store, p_param) r where p_audience in ('user','store','merchants') or private.marketing_allowed(r.user_id));
end $$;
drop function public.admin_broadcast(text, text, text, text, uuid, uuid);
create or replace function public.admin_broadcast(p_audience text, p_title text, p_body text default null, p_link text default null, p_user uuid default null, p_store uuid default null, p_param text default null, p_service boolean default false) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_id bigint; v_n int; v_all int; v_title text := trim(coalesce(p_title, '')); v_body text := nullif(trim(coalesce(p_body, '')), ''); v_link text := nullif(trim(coalesce(p_link, '')), '');
        v_mkt boolean := p_audience not in ('user','store','merchants') and not coalesce(p_service, false);
begin
  if not private.is_content() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  if not private.is_admin() and (p_audience in ('user','store') or p_service) then raise exception 'هذا النوع من الإشعارات لمدير المنصة فقط' using errcode = '42501'; end if;
  if p_audience not in ('all','customers','merchants','user','store','interest','buyers','inactive','governorate') then raise exception 'فئة غير صالحة'; end if;
  if p_audience = 'user' and p_user is null then raise exception 'اختر المستخدم'; end if;
  if p_audience = 'store' and p_store is null then raise exception 'اختر المتجر'; end if;
  if p_audience in ('interest','governorate') and coalesce(p_param, '') = '' then raise exception 'حدّد القسم أو المحافظة'; end if;
  if char_length(v_title) not between 2 and 120 then raise exception 'العنوان بين 2 و120 حرفًا'; end if;
  if char_length(coalesce(v_body, '')) > 1000 then raise exception 'النص أطول من 1000 حرف'; end if;
  if v_link is not null and v_link !~ '^/[^/\\]' then raise exception 'الرابط يجب أن يكون داخليًا ويبدأ بـ /'; end if;
  if p_audience not in ('user','store') and exists (select 1 from public.broadcasts where created_by = auth.uid() and audience not in ('user','store') and created_at > now() - interval '30 seconds') then
    raise exception 'انتظر قليلًا قبل إرسال إشعار جماعي آخر';
  end if;
  insert into public.broadcasts (audience, target_user, target_store, title, body, link, created_by, param)
  values (p_audience, case when p_audience = 'user' then p_user end, case when p_audience = 'store' then p_store end, v_title, v_body, v_link, auth.uid(), p_param) returning id into v_id;
  select count(*) into v_all from private.segment_recipients(p_audience, p_user, p_store, p_param);
  insert into public.notifications (user_id, title, body, link, kind, dedupe_key)
  select r.user_id, v_title, v_body, v_link, case when v_mkt then 'broadcast' else 'service' end, 'bc:' || v_id || ':' || r.user_id
  from private.segment_recipients(p_audience, p_user, p_store, p_param) r where not v_mkt or private.marketing_allowed(r.user_id) on conflict (dedupe_key) do nothing;
  get diagnostics v_n = row_count;
  update public.broadcasts set recipients = v_n, skipped = v_all - v_n where id = v_id;
  return jsonb_build_object('id', v_id, 'recipients', v_n, 'skipped', v_all - v_n);
end $$;
drop policy "broadcasts_admin_read" on public.broadcasts;
create policy "broadcasts read" on public.broadcasts for select using ((select private.is_content()));
create or replace function public.set_privacy(p_personalize boolean, p_marketing boolean) returns void
language plpgsql security definer set search_path to '' as $$
begin
  update public.profiles set personalize = coalesce(p_personalize, personalize), marketing_ok = coalesce(p_marketing, marketing_ok) where id = private.require_user();
end $$;

-- ===== 7) روابط الحملات الخارجية: وجهة داخلية فقط، وقياس بلا بيانات شخصية =====
create table public.campaign_links (
  code       text primary key check (code ~ '^[a-z0-9-]{3,40}$'),
  title      text not null check (char_length(title) between 2 and 120),
  target     text not null check (target ~ '^/([pcs]/[A-Za-z0-9_-]{1,200}|benefits|global|grocery|gifts|trending|stores|search\?sort=discount)?$'),
  channel    text not null default 'instagram' check (channel in ('instagram','facebook','tiktok','whatsapp','telegram','other')),
  post_text  text check (char_length(post_text) <= 1000),
  ends_at    timestamptz,
  is_active  boolean not null default true,
  clicks     int not null default 0,
  orders     int not null default 0,
  revenue    numeric(14,2) not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index campaign_links_created_by_idx on public.campaign_links (created_by);
alter table public.campaign_links enable row level security;
revoke all on public.campaign_links from anon, authenticated;
grant select on public.campaign_links to authenticated;
grant insert (code, title, target, channel, post_text, ends_at, is_active, created_by), update (title, target, channel, post_text, ends_at, is_active) on public.campaign_links to authenticated;
create policy "links read" on public.campaign_links for select to authenticated using ((select private.is_content()));
create policy "links insert" on public.campaign_links for insert to authenticated with check ((select private.is_content()) and created_by = (select auth.uid()));
create policy "links update" on public.campaign_links for update to authenticated using ((select private.is_content())) with check ((select private.is_content()));
alter table public.orders add column if not exists campaign_code text references public.campaign_links (code) on delete set null;
create index if not exists orders_campaign_idx on public.orders (campaign_code) where campaign_code is not null;

/** يفتح الرابط: يعيد الوجهة وحالتها الآن (منتهٍ أو منتج غير متاح)، ويعد الضغطة مرة كل ساعة لكل زائر */
create or replace function public.campaign_open(p_code text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare l public.campaign_links; v_ok boolean := true;
begin
  select * into l from public.campaign_links where code = lower(p_code);
  if not found then return jsonb_build_object('state', 'missing'); end if;
  if not l.is_active or l.ends_at <= now() then return jsonb_build_object('state', 'ended', 'title', l.title); end if;
  if l.target ~ '^/p/' then v_ok := exists (select 1 from public.products where slug = substr(l.target, 4) and status in ('active','out_of_stock'));
  elsif l.target ~ '^/s/' then v_ok := exists (select 1 from public.stores where slug = substr(l.target, 4) and status = 'active');
  elsif l.target ~ '^/c/' then v_ok := exists (select 1 from public.categories where slug = substr(l.target, 4) and is_active); end if;
  if not v_ok then return jsonb_build_object('state', 'ended', 'title', l.title); end if;
  return jsonb_build_object('state', 'ok', 'target', l.target);
end $$;
create or replace function public.campaign_click(p_code text) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if private.rl_hit('cl:' || left(lower(p_code), 40) || ':' || private.client_key(), 1, interval '1 hour') then
    update public.campaign_links set clicks = clicks + 1 where code = lower(p_code) and is_active;
  end if;
end $$;
/** ينسب الطلب الجديد لحملته خلال ساعة من إنشائه، مرة واحدة */
create or replace function public.campaign_order(p_order uuid, p_code text) returns void
language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := private.require_user(); v_total numeric;
begin
  if not exists (select 1 from public.campaign_links where code = lower(p_code) and is_active) then return; end if;
  update public.orders set campaign_code = lower(p_code) where id = p_order and user_id = v_uid and campaign_code is null and created_at > now() - interval '1 hour' returning grand_total into v_total;
  if found then update public.campaign_links set orders = orders + 1, revenue = revenue + v_total where code = lower(p_code); end if;
end $$;

-- ===== 8) الصلاحيات =====
do $$
declare f text;
begin
  foreach f in array array['public.admin_custom_plan(uuid,numeric,int,numeric,int,boolean,text,boolean,boolean)','public.admin_plan_ads(int,int)','public.admin_save_ad_package(int,text,text,text,boolean,int,numeric,boolean)',
    'public.merchant_create_ad(uuid,int,uuid,text,text)','public.merchant_cancel_ad(uuid)','public.merchant_subscription(uuid)','public.merchant_submit_payment(uuid,text,int,uuid,text,text,text,numeric)','public.admin_store_requests(text)',
    'public.admin_review_request(uuid,boolean,text)','public.merchant_publish_story(uuid,text,text,text,text,text,uuid,text,text,int,int)','public.admin_broadcast_count(text,uuid,uuid,text)',
    'public.admin_broadcast(text,text,text,text,uuid,uuid,text,boolean)','public.set_privacy(boolean,boolean)','public.campaign_order(uuid,text)','public.admin_subscribe_store(uuid,int,boolean)','public.admin_review_ad(uuid,boolean,boolean,text)'] loop
    execute 'revoke all on function ' || f || ' from public, anon'; execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
  foreach f in array array['public.get_sponsored_banners()','public.campaign_open(text)','public.campaign_click(text)'] loop
    execute 'revoke all on function ' || f || ' from public'; execute 'grant execute on function ' || f || ' to anon, authenticated';
  end loop;
end $$;

-- عدّاد لوحة الإدارة يشمل الإعلانات التي دُفعت وتنتظر المراجعة، وحدود المحاولات للدوال الجديدة
do $$
declare d text; f regprocedure; t text := '(select count(*) from public.ad_campaigns where status = ''requested'')';
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('admin_ops','admin_overview') loop
    d := pg_get_functiondef(f);
    if position(t in d) = 0 then raise exception '% تغيّرت', f; end if;
    execute replace(d, t, '(select count(*) from public.ad_campaigns where status in (''requested'',''review''))');
  end loop;
  d := pg_get_functiondef('private.check_request()'::regprocedure); t := '      (''chat_open'',             30, interval ''1 hour''),';
  if position(t in d) = 0 then raise exception 'check_request تغيّرت'; end if;
  execute replace(d, t, t || chr(10) || '      (''merchant_submit_payment'', 10, interval ''1 hour''),' || chr(10) || '      (''merchant_create_ad'',    15, interval ''1 hour''),' || chr(10) || '      (''merchant_publish_story'', 30, interval ''1 hour''),' || chr(10) || '      (''campaign_order'',        20, interval ''1 hour''),');
end $$;
