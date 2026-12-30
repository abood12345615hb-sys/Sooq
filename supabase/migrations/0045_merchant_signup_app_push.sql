-- تسجيل التاجر من صفحة إنشاء الحساب بعمولة أو باقة تحددها الإدارة، وإشعارات تطبيق أندرويد والتطبيق مغلق

-- ===== 1) خيارات انضمام التاجر =====
insert into public.app_settings (key, value) values ('public_merchant_signup', '{"commission":true,"plans":true,"rate":10}'::jsonb) on conflict (key) do nothing;
create or replace function private.guard_merchant_signup() returns trigger
language plpgsql security definer set search_path to '' as $$
declare v_rate numeric;
begin
  if jsonb_typeof(new.value) <> 'object' or jsonb_typeof(new.value->'commission') is distinct from 'boolean' or jsonb_typeof(new.value->'plans') is distinct from 'boolean' or jsonb_typeof(new.value->'rate') is distinct from 'number' then raise exception 'خيارات انضمام التاجر غير صالحة'; end if;
  v_rate := (new.value->>'rate')::numeric;
  if v_rate not between 0 and 50 then raise exception 'العمولة بين 0 و50%%'; end if;
  if not (new.value->>'commission')::boolean and not (new.value->>'plans')::boolean then raise exception 'فعّل خيارًا واحدًا على الأقل: العمولة أو الباقات'; end if;
  new.value := jsonb_build_object('commission', new.value->'commission', 'plans', new.value->'plans', 'rate', v_rate);
  return new;
end $$;
revoke all on function private.guard_merchant_signup() from public, anon, authenticated;
create trigger trg_guard_merchant_signup before insert or update on public.app_settings for each row when (new.key = 'public_merchant_signup') execute function private.guard_merchant_signup();

alter table public.stores add column if not exists signup_mode text check (signup_mode in ('commission', 'plan'));
alter table public.stores add column if not exists signup_plan_id int references public.subscription_plans (id) on delete set null;
create index if not exists stores_signup_plan_idx on public.stores (signup_plan_id) where signup_plan_id is not null;
grant select (signup_mode, signup_plan_id) on public.stores to authenticated;

/** ما يُعرض لمن يريد فتح متجر. إن لم توجد أي باقة معروضة تبقى العمولة متاحة حتى لا تُغلق الصفحة */
create or replace function public.seller_options() returns jsonb
language sql stable security definer set search_path to '' as $$
  with s as (select private.setting('public_merchant_signup', '{"commission":true,"plans":true,"rate":10}'::jsonb) v),
  p as (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'price', price, 'days', period_days, 'commission', coalesce(commission_rate, (s.v->>'rate')::numeric), 'max_products', max_products, 'story', story_included, 'ads', ads_included, 'features', features) order by price), '[]'::jsonb) l
        from public.subscription_plans, s where is_active and store_id is null and (s.v->>'plans')::boolean)
  select jsonb_build_object('commission', (s.v->>'commission')::boolean or p.l = '[]'::jsonb, 'rate', (s.v->>'rate')::numeric, 'plans', p.l) from s, p
$$;

drop function public.become_seller(text, text, text, int, text);
create or replace function public.become_seller(p_name text, p_slug text, p_phone text, p_city int, p_description text default null, p_mode text default null, p_plan int default null) returns uuid
language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := private.require_user(); v_id uuid; o jsonb := public.seller_options(); v_mode text := coalesce(p_mode, 'commission');
begin
  if v_mode = 'commission' and not (o->>'commission')::boolean then raise exception 'اختر باقة اشتراك لفتح المتجر'; end if;
  if v_mode = 'plan' and not exists (select 1 from jsonb_array_elements(o->'plans') x where (x->>'id')::int = p_plan) then raise exception 'هذه الباقة لم تعد متاحة. اختر من الخيارات الحالية'; end if;
  if v_mode not in ('commission', 'plan') then raise exception 'نظام غير صالح'; end if;
  if (select count(*) from public.stores where owner_id = v_uid and status in ('pending','active','suspended')) >= 3 then raise exception 'وصلت للحد الأقصى من المتاجر'; end if;
  if exists (select 1 from public.stores where slug = lower(trim(p_slug))) then raise exception 'رابط المتجر مستخدم، اختر رابطًا آخر'; end if;
  insert into public.stores (owner_id, name, slug, phone, city_id, description, commission_rate, signup_mode, signup_plan_id)
  values (v_uid, trim(p_name), lower(trim(p_slug)), p_phone, p_city, nullif(trim(p_description), ''), (o->>'rate')::numeric, v_mode, case when v_mode = 'plan' then p_plan end) returning id into v_id;
  insert into public.store_members (store_id, user_id, role, permissions) values (v_id, v_uid, 'owner', '{orders,products,inventory,pricing,finance,team}');
  insert into public.notifications (user_id, title, body, link, kind)
  select ur.user_id, 'طلب انضمام متجر جديد', trim(p_name) || ' — ' || case when v_mode = 'plan' then 'باقة ' || (select name from public.subscription_plans where id = p_plan) else 'بالعمولة' end, '/admin/stores', 'admin'
  from public.user_roles ur where ur.role in ('super_admin','admin');
  return v_id;
end $$;
revoke all on function public.become_seller(text, text, text, int, text, text, int) from public, anon;
grant execute on function public.become_seller(text, text, text, int, text, text, int) to authenticated;
revoke all on function public.seller_options() from public;
grant execute on function public.seller_options() to anon, authenticated;

/** الباقة المجانية لا تنتظر إثبات دفع: تبدأ مع اعتماد المتجر. المدفوعة تبدأ عند اعتماد الدفع فقط */
create or replace function private.start_free_signup_plan() returns trigger
language plpgsql security definer set search_path to '' as $$
declare pl public.subscription_plans;
begin
  select * into pl from public.subscription_plans where id = new.signup_plan_id and price = 0 and is_active and store_id is null;
  if found and not exists (select 1 from public.store_subscriptions where store_id = new.id) then perform private.activate_plan(new.id, pl, true); end if;
  return null;
end $$;
revoke all on function private.start_free_signup_plan() from public, anon, authenticated;
create trigger trg_free_signup_plan after update of status on public.stores for each row when (old.status = 'pending' and new.status = 'active' and new.signup_plan_id is not null) execute function private.start_free_signup_plan();

-- ===== 2) أجهزة تطبيق أندرويد: يسأل التطبيق عن الجديد وهو مغلق، برمز عشوائي خاص بالجهاز لا بجلسة المستخدم =====
create table private.app_devices (
  token_hash bytea primary key,  -- لا نخزّن الرمز نفسه
  user_id    uuid not null references public.profiles (id) on delete cascade,
  seen_until timestamptz not null default now(),
  created_at timestamptz not null default now(), polled_at timestamptz
);
create index app_devices_user_idx on private.app_devices (user_id);
alter table private.app_devices enable row level security;
revoke all on private.app_devices from public, anon, authenticated;

create or replace function public.register_app_device(p_token text) returns void
language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := private.require_user();
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' then raise exception 'رمز جهاز غير صالح'; end if;
  insert into private.app_devices (token_hash, user_id) values (sha256(convert_to(p_token, 'UTF8')), v_uid)
  on conflict (token_hash) do update set seen_until = case when private.app_devices.user_id = excluded.user_id then private.app_devices.seen_until else now() end, user_id = excluded.user_id;
  delete from private.app_devices where token_hash in (select token_hash from private.app_devices where user_id = v_uid order by coalesce(polled_at, created_at) desc offset 10);
end $$;
/** إيقاف الإشعارات أو تسجيل الخروج. الرمز نفسه يكفي، فقد تكون الجلسة انتهت */
create or replace function public.unregister_app_device(p_token text) returns void
language sql security definer set search_path to '' as $$ delete from private.app_devices where token_hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8')) $$;

/** الإشعارات غير المقروءة منذ آخر سؤال، كل إشعار مرة واحدة. known=false تعني أن الجهاز لم يعد مربوطًا */
create or replace function public.app_inbox(p_token text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare d private.app_devices; v_now timestamptz := clock_timestamp(); v jsonb;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' then return jsonb_build_object('known', false, 'items', '[]'::jsonb); end if;
  select * into d from private.app_devices where token_hash = sha256(convert_to(p_token, 'UTF8')) for update;
  if not found or (select status from public.profiles where id = d.user_id) is distinct from 'active' then return jsonb_build_object('known', false, 'items', '[]'::jsonb); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'title', left(n.title, 120), 'body', left(coalesce(n.body, ''), 500), 'link', case when n.link ~ '^/[^/\\]' then left(n.link, 300) end) order by n.created_at), '[]'::jsonb) into v
  from (select id, title, body, link, created_at from public.notifications where user_id = d.user_id and read_at is null and created_at > greatest(d.seen_until, v_now - interval '3 days') and created_at <= v_now order by created_at desc limit 5) n;
  update private.app_devices set seen_until = v_now, polled_at = v_now where token_hash = d.token_hash;
  return jsonb_build_object('known', true, 'items', v);
end $$;
revoke all on function public.register_app_device(text) from public, anon;
grant execute on function public.register_app_device(text) to authenticated;
revoke all on function public.unregister_app_device(text), public.app_inbox(text) from public;
grant execute on function public.unregister_app_device(text), public.app_inbox(text) to anon, authenticated;
