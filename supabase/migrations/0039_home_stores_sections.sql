-- الواجهة الرئيسية وصفحة المتاجر والأقسام المتخصصة (بنود 6.5 و8 و9 و10 و11.3 و11.4)

-- ===== الأقسام المتخصصة: قسم رئيسي يصبح له مدخل مستقل، ويمكن إخفاء منتجاته من شبكة الرئيسية =====
alter table public.categories add column if not exists section text check (section in ('grocery', 'gifts'));
alter table public.categories add column if not exists hide_from_home boolean not null default false;
create unique index if not exists categories_section_idx on public.categories (section) where section is not null;
insert into public.categories (parent_id, name_ar, slug, icon, color, sort) values (null, 'التحف والهدايا', 'gifts', 'gift', '#DB2777', 9) on conflict (slug) do nothing;
insert into public.categories (parent_id, name_ar, slug, icon, color, sort)
select c.id, x.n, x.s, 'gift', '#DB2777', x.o from public.categories c, (values ('هدايا رجالية', 'gifts-men', 1), ('هدايا نسائية', 'gifts-women', 2), ('هدايا أطفال', 'gifts-kids', 3), ('تحف وديكور', 'antiques', 4), ('باقات ومناسبات', 'occasions', 5)) x(n, s, o)
where c.slug = 'gifts' on conflict (slug) do nothing;
insert into public.categories (parent_id, name_ar, slug, icon, color, sort)
select c.id, x.n, x.s, 'package', '#16A34A', x.o from public.categories c, (values ('معلبات ومواد جافة', 'pantry', 3), ('مشروبات', 'drinks', 4), ('حلويات ومكسرات', 'sweets', 5), ('منظفات', 'cleaning', 6)) x(n, s, o)
where c.slug = 'grocery' on conflict (slug) do nothing;
update public.categories set section = 'grocery', hide_from_home = true, name_ar = 'المواد الغذائية' where slug = 'grocery' and section is null;
update public.categories set section = 'gifts' where slug = 'gifts' and section is null;

/** الأقسام الظاهرة للعملاء: كل قسم فيه أو في فروعه منتج واحد على الأقل معروض من متجر نشط */
create or replace function public.category_tree() returns jsonb
language sql stable security definer set search_path to '' as $$
  with recursive live as (
    select p.category_id id, count(*)::int n from public.products p
    where p.status in ('active','out_of_stock') and exists (
      select 1 from public.product_variants pv join public.seller_offers so on so.variant_id = pv.id join public.stores s on s.id = so.store_id
      where pv.product_id = p.id and pv.is_active and so.status in ('active','out_of_stock') and s.status = 'active')
    group by 1
  ), up as (
    select c.id, c.parent_id, l.n from public.categories c join live l on l.id = c.id where c.is_active
    union all select c.id, c.parent_id, u.n from public.categories c join up u on u.parent_id = c.id where c.is_active
  ), t as (select id, sum(n)::int n from up group by 1)
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'parent_id', c.parent_id, 'name_ar', c.name_ar, 'slug', c.slug, 'icon', c.icon,
           'color', c.color, 'sort', c.sort, 'section', c.section, 'count', t.n) order by c.sort, c.id), '[]'::jsonb)
  from t join public.categories c on c.id = t.id
$$;

-- ===== أنواع المتاجر (تديرها الإدارة وتربط بها المتاجر) =====
create table if not exists public.store_types (
  id        smallint generated always as identity primary key,
  slug      text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name_ar   text not null check (char_length(name_ar) between 2 and 40),
  sort      smallint not null default 0,
  is_active boolean not null default true
);
create table if not exists public.store_type_links (
  store_id uuid not null references public.stores (id) on delete cascade,
  type_id  smallint not null references public.store_types (id) on delete cascade,
  primary key (store_id, type_id)
);
create index if not exists store_type_links_type_idx on public.store_type_links (type_id);
insert into public.store_types (slug, name_ar, sort) values ('online', 'متاجر إلكترونية', 1), ('mall', 'مراكز تجارية', 2), ('hypermarket', 'هايبرماركت', 3), ('shop', 'محلات', 4), ('gifts', 'تحف وهدايا', 5)
on conflict (slug) do nothing;
alter table public.store_types enable row level security;
alter table public.store_type_links enable row level security;
revoke all on public.store_types, public.store_type_links from anon, authenticated;
grant select on public.store_types, public.store_type_links to anon, authenticated;
grant insert, update on public.store_types to authenticated;
grant insert, delete on public.store_type_links to authenticated;
create policy "types read" on public.store_types for select using (is_active or (select private.is_admin()));
create policy "types insert" on public.store_types for insert to authenticated with check ((select private.is_admin()));
create policy "types update" on public.store_types for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "type links read" on public.store_type_links for select using (true);
create policy "type links insert" on public.store_type_links for insert to authenticated with check ((select private.is_admin()));
create policy "type links delete" on public.store_type_links for delete to authenticated using ((select private.is_admin()));

/** دليل المتاجر: أنواعها والأقسام التي تبيع فيها فعلًا. الترتيب يتنوع كل يوم حتى لا تحتكر المتاجر نفسها أول القائمة */
create or replace function public.store_directory() returns jsonb
language sql stable security definer set search_path to '' as $$
  with recursive tree as (
    select id leaf, id anc, parent_id from public.categories where is_active
    union all select t.leaf, c.id, c.parent_id from tree t join public.categories c on c.id = t.parent_id where c.is_active
  ), sells as (
    select so.store_id, p.category_id, count(distinct p.id)::int n
    from public.seller_offers so join public.product_variants pv on pv.id = so.variant_id and pv.is_active join public.products p on p.id = pv.product_id
    where so.status in ('active','out_of_stock') and p.status in ('active','out_of_stock') group by 1, 2
  )
  select jsonb_build_object(
    'types', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'slug', slug, 'name', name_ar) order by sort, id), '[]'::jsonb) from public.store_types ty where is_active
              and exists (select 1 from public.store_type_links l join public.stores s on s.id = l.store_id and s.status = 'active' where l.type_id = ty.id)),
    'stores', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'slug', s.slug, 'description', s.description, 'logo_url', s.logo_url,
        'rating_avg', s.rating_avg, 'rating_count', s.rating_count, 'city', c.name_ar,
        'types', (select coalesce(jsonb_agg(l.type_id), '[]'::jsonb) from public.store_type_links l where l.store_id = s.id),
        'cats', (select coalesce(jsonb_agg(distinct t.anc), '[]'::jsonb) from sells x join tree t on t.leaf = x.category_id where x.store_id = s.id),
        'products', (select coalesce(sum(x.n), 0) from sells x where x.store_id = s.id)) order by md5(s.id::text || current_date::text)), '[]'::jsonb)
      from (select * from public.stores where status = 'active' order by is_featured desc, rating_count desc limit 300) s left join public.cities c on c.id = s.city_id))
$$;
revoke all on function public.category_tree(), public.store_directory() from public;
grant execute on function public.category_tree(), public.store_directory() to anon, authenticated;

-- ===== شبكة الرئيسية بلا منتجات الأقسام المستقلة =====
do $$
declare d text := pg_get_functiondef('public.search_products(text,text,text,integer,numeric,numeric,boolean,text,integer,integer)'::regprocedure); a text; b text;
begin
  a := 'p_offset integer DEFAULT 0)'; b := '      and (v_cat_ids is null or p.category_id = any(v_cat_ids))';
  if position(a in d) = 0 or position(b in d) = 0 or position('  with base as (' in d) = 0 then raise exception 'search_products تغيّرت'; end if;
  d := replace(d, a, 'p_offset integer DEFAULT 0, p_home boolean DEFAULT false)');
  d := replace(d, 'v_cat_ids int[]; v_res jsonb;', 'v_cat_ids int[]; v_hide int[]; v_res jsonb;');
  d := replace(d, '  with base as (', '  if coalesce(p_home, false) then
    with recursive t as (
      select id from public.categories where hide_from_home
      union all select c.id from public.categories c join t on c.parent_id = t.id)
    select array_agg(id) into v_hide from t;
  end if;

  with base as (');
  d := replace(d, b, b || chr(10) || '      and (v_hide is null or not p.category_id = any(v_hide))');
  drop function public.search_products(text,text,text,integer,numeric,numeric,boolean,text,integer,integer);
  execute d;
end $$;
revoke all on function public.search_products(text,text,text,integer,numeric,numeric,boolean,text,integer,integer,boolean) from public;
grant execute on function public.search_products(text,text,text,integer,numeric,numeric,boolean,text,integer,integer,boolean) to anon, authenticated;

-- الإعلانات الممولة داخل القسم المتخصص تخصه وحده
do $$
declare d text := pg_get_functiondef('public.get_sponsored(text,integer)'::regprocedure); a text := 'p_limit integer DEFAULT 4)'; b text := 'where a.status = ''active'' and a.placement = p_placement';
begin
  if position(a in d) = 0 or position(b in d) = 0 then raise exception 'get_sponsored تغيّرت'; end if;
  d := replace(replace(d, a, 'p_limit integer DEFAULT 4, p_section text DEFAULT NULL::text)'), b, b || '
      and (p_section is null or p.category_id in (select c.id from public.categories c left join public.categories r on r.id = c.parent_id where p_section in (c.section, r.section)))');
  drop function public.get_sponsored(text,integer);
  execute d;
end $$;
revoke all on function public.get_sponsored(text,integer,text) from public;
grant execute on function public.get_sponsored(text,integer,text) to anon, authenticated;

-- ===== البنرات: صورة منتج أو عرض، وموضع «حملة» مكان البطاقة المحذوفة =====
alter table public.content_blocks drop constraint if exists content_blocks_image_check;
alter table public.content_blocks add constraint content_blocks_image_check check (image_url is null or private.valid_image_url(image_url));
insert into public.app_settings (key, value) values ('public_banner_style', '"split"'::jsonb) on conflict (key) do nothing;

-- ===== تحديث الصفحات المخزّنة =====
create or replace function private.touch_paths(p_paths text[]) returns void
language sql security definer set search_path to '' as $$
  insert into private.page_touch as t (path)
  select distinct p from unnest(p_paths) p where p ~ '^/([pcs]/[A-Za-z0-9_-]+|stores|categories|grocery|gifts|global)?$' order by 1
  on conflict (path) do update set touched_at = now(), next_try = now(), request_id = null
$$;
create or replace function private.touch_product(p_product uuid, p_slug text default null) returns void
language sql security definer set search_path to '' as $$
  select private.touch_paths(array(
    select '/p/' || p.slug from public.products p where p.id = p_product
    union select '/p/' || p_slug where p_slug is not null
    union select x from public.products p join public.categories c0 on c0.id = p.category_id
          join public.categories c on c.id in (c0.id, c0.parent_id) cross join lateral (values ('/c/' || c.slug), ('/' || c.section)) v(x) where p.id = p_product and x is not null
    union select '/s/' || s.slug from public.product_variants pv join public.seller_offers so on so.variant_id = pv.id
          join public.stores s on s.id = so.store_id where pv.product_id = p_product
    union select '/'))
$$;
do $$
declare d text := pg_get_functiondef('private.trg_touch_pages()'::regprocedure);
begin
  if position('array[''/'', ''/stores'', ''/s/''' in d) = 0 or position('array[''/'', ''/categories'', ''/c/''' in d) = 0 or position('      else null;' in d) = 0 then raise exception 'trg_touch_pages تغيّرت'; end if;
  d := replace(d, 'array[''/'', ''/stores'', ''/s/''', 'array[''/'', ''/stores'', ''/grocery'', ''/gifts'', ''/s/''');
  d := replace(d, 'array[''/'', ''/categories'', ''/c/''', 'array[''/'', ''/categories'', ''/stores'', ''/grocery'', ''/gifts'', ''/c/''');
  execute replace(d, '      else null;', '      when ''store_types'', ''store_type_links'' then
        perform private.touch_paths(array[''/stores'', ''/grocery'', ''/gifts'']);
      when ''global_stores'' then perform private.touch_paths(array[''/global'']);
      when ''app_settings'' then perform private.touch_paths(array[''/'']);
      else null;');
end $$;
create trigger zz_touch_pages after insert or update or delete on public.store_types for each row execute function private.trg_touch_pages();
create trigger zz_touch_pages after insert or delete on public.store_type_links for each row execute function private.trg_touch_pages();
create trigger zz_touch_pages after insert or update on public.app_settings for each row when (new.key = 'public_banner_style') execute function private.trg_touch_pages();
