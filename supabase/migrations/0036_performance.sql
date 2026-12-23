-- 1) فهارس مبنية على الاستعلامات الفعلية
-- العروض: البحث وصفحة المنتج يقرآن المتاح والنافد معًا، والفهرس القديم يغطي المتاح فقط
create index if not exists seller_offers_variant_live_idx on public.seller_offers (variant_id) where status in ('active','out_of_stock');
drop index if exists public.seller_offers_variant_id_idx;
create index if not exists seller_offers_variant_all_idx on public.seller_offers (variant_id);
-- المنتجات المعروضة مرتبة بالأحدث، عمومًا وداخل القسم
create index if not exists products_live_created_idx on public.products (created_at desc) where status in ('active','out_of_stock');
create index if not exists products_live_category_idx on public.products (category_id, created_at desc) where status in ('active','out_of_stock');
-- الترندات: يكفي الفهرس وحده دون قراءة الجدول
create index if not exists activity_events_trend_idx on public.activity_events (created_at desc) include (product_id, event);
drop index if exists public.activity_events_created_idx;
-- عدّاد الإشعارات غير المقروءة يُحسب مع كل فتح للتطبيق
create index if not exists notifications_unread_idx on public.notifications (user_id) where read_at is null;
-- قوائم الإدارة والتاجر المرتبة بالأحدث دون تحديد حالة
create index if not exists orders_created_idx on public.orders (created_at desc);
create index if not exists sub_orders_store_created_idx on public.sub_orders (store_id, created_at desc);
create index if not exists wishlists_user_created_idx on public.wishlists (user_id, created_at desc);
create index if not exists addresses_user_live_idx on public.addresses (user_id, is_default desc, created_at desc) where archived_at is null;
create index if not exists stores_active_rank_idx on public.stores (is_featured desc, rating_count desc) where status = 'active';
-- مفاتيح خارجية بلا فهرس
create index if not exists ad_campaigns_created_by_idx on public.ad_campaigns (created_by);
create index if not exists ad_campaigns_reviewed_by_idx on public.ad_campaigns (reviewed_by);
create index if not exists broadcasts_created_by_idx on public.broadcasts (created_by);
create index if not exists broadcasts_target_store_idx on public.broadcasts (target_store);
create index if not exists broadcasts_target_user_idx on public.broadcasts (target_user);
create index if not exists erp_store_grants_granted_by_idx on public.erp_store_grants (granted_by);
create index if not exists locations_city_idx on public.locations (city_id);
create index if not exists locations_governorate_idx on public.locations (governorate_id);
create index if not exists profiles_currency_idx on public.profiles (currency);
create index if not exists settlements_paid_by_idx on public.settlements (paid_by);
create index if not exists store_charges_created_by_idx on public.store_charges (created_by);
create index if not exists store_subscriptions_created_by_idx on public.store_subscriptions (created_by);
-- فهارس مكررة: كل كتابة تحدّثها بلا فائدة
drop index if exists public.orders_status_idx;            -- مطابق لـ orders_status_created_at_idx
drop index if exists public.search_queries_created_idx;   -- مطابق لـ search_queries_created_at_idx
drop index if exists public.sub_orders_status_idx;        -- بداية sub_orders_store_id_status_created_at_idx
drop index if exists public.user_roles_user_id_idx;       -- بداية user_roles_user_id_role_key

-- 2) السلة: العدد والمجموع في طلب واحد
create or replace function private.cart_brief(p_user uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('count', coalesce(sum(l.qty), 0),
    'total', coalesce(sum((l.unit_price - l.unit_discount) * l.qty) filter (where l.ok), 0))
  from private.cart_lines(p_user) l
$$;
revoke all on function private.cart_brief(uuid) from public, anon, authenticated;

create or replace function public.cart_add(p_offer uuid, p_qty integer default 1) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := private.require_user(); v_have int;
begin
  if coalesce(p_qty, 0) < 1 then raise exception 'الكمية غير صالحة'; end if;
  select ci.qty into v_have from public.cart_items ci join public.carts c on c.id = ci.cart_id
   where c.user_id = v_uid and ci.offer_id = p_offer for update of ci;
  perform public.cart_set_item(p_offer, least(coalesce(v_have, 0) + least(p_qty, 99), 99));
  return private.cart_brief(v_uid);
end $$;
revoke all on function public.cart_add(uuid, integer) from public, anon;
grant execute on function public.cart_add(uuid, integer) to authenticated;

do $$
declare d text := pg_get_functiondef('public.get_my_context()'::regprocedure);
  a text := '''points'', private.points_balance(auth.uid()),';
begin
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'get_my_context تغيّرت'; end if;
  execute replace(d, a, a || chr(10) || '    ''cart'', private.cart_brief(auth.uid()),');
end $$;

-- 3) الصفحات المخزّنة: تُحدَّث عند تغيّر محتواها فقط، بدل إعادة بنائها دوريًا
create table if not exists private.page_touch (
  path       text primary key,
  touched_at timestamptz not null default now(),
  next_try   timestamptz not null default now(),
  request_id bigint
);
alter table private.page_touch enable row level security;
revoke all on private.page_touch from public, anon, authenticated;

create or replace function private.touch_paths(p_paths text[]) returns void
language sql security definer set search_path to '' as $$
  insert into private.page_touch as t (path)
  select distinct p from unnest(p_paths) p where p ~ '^/([pcs]/[A-Za-z0-9_-]+|stores|categories)?$' order by 1
  on conflict (path) do update set touched_at = now(), next_try = now(), request_id = null
$$;
create or replace function private.touch_product(p_product uuid, p_slug text default null) returns void
language sql security definer set search_path to '' as $$
  select private.touch_paths(array(
    select '/p/' || p.slug from public.products p where p.id = p_product
    union select '/p/' || p_slug where p_slug is not null
    union select '/c/' || c.slug from public.products p join public.categories c0 on c0.id = p.category_id
          join public.categories c on c.id in (c0.id, c0.parent_id) where p.id = p_product
    union select '/s/' || s.slug from public.product_variants pv join public.seller_offers so on so.variant_id = pv.id
          join public.stores s on s.id = so.store_id where pv.product_id = p_product
    union select '/'))
$$;

-- لا يجوز أن يُفشل تحديثُ الصفحات عمليةَ بيع أو تعديل: أي خطأ هنا يُسجَّل ويُتجاوز
create or replace function private.trg_touch_pages() returns trigger
language plpgsql security definer set search_path to '' as $$
declare r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end); v_slug text;
begin
  begin
    case tg_table_name
      when 'products' then
        if tg_op <> 'INSERT' then v_slug := to_jsonb(old)->>'slug'; end if;
        perform private.touch_product((r->>'id')::uuid, v_slug);
        if tg_op = 'UPDATE' and (to_jsonb(old)->>'category_id') is distinct from (r->>'category_id') then
          perform private.touch_paths(array(select '/c/' || slug from public.categories where id = (to_jsonb(old)->>'category_id')::int));
        end if;
      when 'seller_offers' then
        perform private.touch_product((select pv.product_id from public.product_variants pv where pv.id = (r->>'variant_id')::uuid));
      when 'inventory_levels' then
        perform private.touch_product((select pv.product_id from public.seller_offers so join public.product_variants pv on pv.id = so.variant_id where so.id = (r->>'offer_id')::uuid));
      when 'product_images' then
        perform private.touch_product((r->>'product_id')::uuid);
      when 'reviews' then
        perform private.touch_product((r->>'product_id')::uuid);
      when 'merchant_discounts' then
        if r->>'offer_id' is not null then
          perform private.touch_product((select pv.product_id from public.seller_offers so join public.product_variants pv on pv.id = so.variant_id where so.id = (r->>'offer_id')::uuid));
        else
          perform private.touch_product(t.product_id) from (select distinct pv.product_id from public.seller_offers so
            join public.product_variants pv on pv.id = so.variant_id where so.store_id = (r->>'store_id')::uuid limit 500) t;
        end if;
      when 'stores' then
        perform private.touch_paths(array['/', '/stores', '/s/' || (r->>'slug')]);
        if tg_op = 'UPDATE' and (to_jsonb(old)->>'status') is distinct from (r->>'status') then
          perform private.touch_product(t.product_id) from (select distinct pv.product_id from public.seller_offers so
            join public.product_variants pv on pv.id = so.variant_id where so.store_id = (r->>'id')::uuid limit 500) t;
        end if;
      when 'categories' then
        perform private.touch_paths(array['/', '/categories', '/c/' || (r->>'slug')]);
      when 'content_blocks' then
        perform private.touch_paths(array['/']);
      else null;
    end case;
  exception when others then raise log 'touch_pages %: %', tg_table_name, sqlerrm; end;
  return null;
end $$;
revoke all on function private.touch_paths(text[]), private.touch_product(uuid, text), private.trg_touch_pages() from public, anon, authenticated;

create or replace trigger zz_touch_pages after insert or delete or update of name, slug, description, category_id, brand_id, specs, status, rating_avg
  on public.products for each row execute function private.trg_touch_pages();
create or replace trigger zz_touch_pages after insert or delete or update of price, compare_at_price, status, variant_id
  on public.seller_offers for each row execute function private.trg_touch_pages();
create or replace trigger zz_touch_pages after update on public.inventory_levels
  for each row when ((old.qty_available > 0) is distinct from (new.qty_available > 0)) execute function private.trg_touch_pages();
create or replace trigger zz_touch_pages_ins after insert on public.inventory_levels
  for each row when (new.qty_available > 0) execute function private.trg_touch_pages();
create or replace trigger zz_touch_pages after insert or update or delete on public.product_images for each row execute function private.trg_touch_pages();
create or replace trigger zz_touch_pages after insert or update of status, comment on public.reviews for each row execute function private.trg_touch_pages();
create or replace trigger zz_touch_pages after insert or update or delete on public.merchant_discounts for each row execute function private.trg_touch_pages();
create or replace trigger zz_touch_pages after insert or update of name, slug, status, description, logo_url, cover_url, is_featured, rating_avg, city_id, prep_time_hours
  on public.stores for each row execute function private.trg_touch_pages();
create or replace trigger zz_touch_pages after insert or update or delete on public.categories for each row execute function private.trg_touch_pages();
create or replace trigger zz_touch_pages after insert or update or delete on public.content_blocks for each row execute function private.trg_touch_pages();

create or replace function private.page_refresh_tick() returns void
language plpgsql security definer set search_path to '' as $$
declare v_paths jsonb; v_req bigint; v_relay text; v_secret text; r record;
begin
  if not exists (select 1 from private.page_touch) then return; end if;   -- الحالة الغالبة: لا شيء تغيّر
  if not pg_try_advisory_xact_lock(hashtext('page_refresh_tick')) then return; end if;
  for r in select h.id, h.status_code from net._http_response h where h.id in (select request_id from private.page_touch where request_id is not null) loop
    if r.status_code = 200 then delete from private.page_touch where request_id = r.id;
    else update private.page_touch set request_id = null, next_try = now() + case when r.status_code is null then interval '30 seconds' else interval '10 minutes' end where request_id = r.id;
    end if;
  end loop;
  update private.page_touch set request_id = null where request_id is not null and next_try < now() - interval '5 minutes';

  v_relay := private.setting('notify', '{}'::jsonb)->'push'->>'relay_url';
  if coalesce(v_relay, '') !~ '^https://[^/]+/api/push/send$' then return; end if;
  select jsonb_agg(path) into v_paths from (select path from private.page_touch where request_id is null and next_try <= now() order by touched_at limit 200) t;
  if v_paths is null then return; end if;
  v_secret := private.secret('push_relay_secret');
  if v_secret is null then return; end if;
  select net.http_post(url := regexp_replace(v_relay, '/api/push/send$', '/api/revalidate'), body := jsonb_build_object('paths', v_paths),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-relay-secret', v_secret), timeout_milliseconds := 15000) into v_req;
  update private.page_touch set request_id = v_req, next_try = now() where path in (select jsonb_array_elements_text(v_paths));
end $$;
revoke all on function private.page_refresh_tick() from public, anon, authenticated;

-- 4) فهرسة الصور: لا تُقرأ الأسرار والإعدادات كل دقيقة إلا إن وُجد عمل
do $$
declare d text := pg_get_functiondef('private.image_index_tick()'::regprocedure);
  a text := '  if not pg_try_advisory_xact_lock(hashtext(''image_index_tick'')) then return; end if;';
  b text := '  v_secret text := private.secret(''push_relay_secret'');';
  c text := '  if v_model is null or v_secret is null or';
  e text := '  select net.http_post(url := regexp_replace(v_relay';
begin
  if position(a in d) = 0 or position(b in d) = 0 or position(c in d) = 0 or position(e in d) = 0 then raise exception 'image_index_tick تغيّرت'; end if;
  d := replace(d, b, '  v_secret text;');
  d := replace(d, c, '  if v_model is null or');
  d := replace(d, e, '  v_secret := private.secret(''push_relay_secret'');' || chr(10) || '  if v_secret is null then return; end if;' || chr(10) || e);
  execute d;
end $$;

-- مهمة واحدة كل دقيقة بدل مهمتين
select cron.alter_job((select jobid from cron.job where jobname = 'sawqy-image-index'), command := 'select private.image_index_tick(), private.page_refresh_tick()');
analyze public.products; analyze public.seller_offers; analyze public.activity_events; analyze public.notifications;
