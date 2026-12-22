-- 0033: البحث بالصورة
-- كل صورة منتج لها بصمة (embedding) تُحسب في الموقع عبر /api/image-search/embed وتُخزَّن هنا.
-- المقارنة دقيقة (فحص كامل بلا فهرس تقريبي) لأن الدقة أهم، وهي سريعة حتى عشرات آلاف الصور.
create extension if not exists vector with schema extensions;

insert into public.app_settings (key, value) values
  ('image_search', '{"model":"siglip2-b16-224-q4-v1","exact":0.90,"margin":0.04,"similar":0.72}')
on conflict (key) do nothing;

create table if not exists private.image_vectors (
  image_id   uuid primary key references public.product_images(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  url        text not null,
  model      text not null,
  embedding  extensions.vector(768) not null,
  updated_at timestamptz not null default now()
);
create index if not exists image_vectors_product_idx on private.image_vectors (product_id);

create table if not exists private.image_jobs (
  image_id   uuid primary key references public.product_images(id) on delete cascade,
  url        text not null,
  request_id bigint,
  sent_at    timestamptz,
  attempts   int not null default 0,
  next_try   timestamptz not null default now(),
  last_error text
);
create index if not exists image_jobs_request_idx on private.image_jobs (request_id) where request_id is not null;

alter table private.image_vectors enable row level security;
alter table private.image_jobs enable row level security;
revoke all on private.image_vectors, private.image_jobs from public, anon, authenticated;

-- فهرسة تلقائية: تجمع ردود الموقع السابقة ثم ترسل الصور الجديدة أو التي تغيّر رابطها
create or replace function private.image_index_tick() returns void
language plpgsql security definer set search_path to '' as $$
declare
  cfg jsonb := private.setting('image_search', '{}'::jsonb);
  v_model text := cfg->>'model';
  v_secret text := private.secret('push_relay_secret');
  v_relay text := private.setting('notify', '{}'::jsonb)->'push'->>'relay_url';
  r record; it jsonb; v_json jsonb; v_images jsonb; v_req bigint;
begin
  if not pg_try_advisory_xact_lock(hashtext('image_index_tick')) then return; end if;

  for r in select h.id, h.status_code, h.content, h.error_msg from net._http_response h
           where h.id in (select request_id from private.image_jobs where request_id is not null) loop
    begin v_json := r.content::jsonb; exception when others then v_json := null; end;
    if r.status_code = 200 and v_json->>'model' = v_model and jsonb_typeof(v_json->'results') = 'array' then
      for it in select * from jsonb_array_elements(v_json->'results') loop
        if it ? 'v' then
          insert into private.image_vectors as iv (image_id, product_id, url, model, embedding)
          select i.id, i.product_id, i.url, v_model, (it->>'v')::extensions.vector
          from public.product_images i join private.image_jobs j on j.image_id = i.id and j.request_id = r.id
          where i.id = (it->>'id')::uuid and i.url = it->>'url'
          on conflict (image_id) do update set product_id = excluded.product_id, url = excluded.url, model = excluded.model,
                                               embedding = excluded.embedding, updated_at = now();
          delete from private.image_jobs where image_id = (it->>'id')::uuid and request_id = r.id;
        else
          -- الصورة نفسها معطوبة: تباعد متزايد حتى يوم
          update private.image_jobs set request_id = null, attempts = attempts + 1, last_error = left(it->>'error', 200),
                 next_try = now() + make_interval(mins => least(10 * (2 ^ least(attempts, 8))::int, 1440))
          where image_id = (it->>'id')::uuid and request_id = r.id;
        end if;
      end loop;
    end if;
    -- فشل الطلب كله، أو صور لم يشملها الرد
    update private.image_jobs set request_id = null, next_try = now() + interval '10 minutes',
           last_error = left(coalesce(r.status_code::text, 'timeout') || ' ' || coalesce(r.error_msg, ''), 200)
    where request_id = r.id;
  end loop;
  update private.image_jobs set request_id = null, next_try = now(), last_error = 'لا توجد استجابة'
  where request_id is not null and sent_at < now() - interval '10 minutes';

  if v_model is null or v_secret is null or coalesce(v_relay, '') !~ '^https://[^/]+/api/push/send$' then return; end if;

  with todo as (
    select i.id, i.url from public.product_images i
    join public.products p on p.id = i.product_id and p.archived_at is null
    left join private.image_vectors v on v.image_id = i.id and v.url = i.url and v.model = v_model
    left join private.image_jobs j on j.image_id = i.id
    where v.image_id is null and i.url like 'https://%'
      and (j.image_id is null or (j.request_id is null and (j.next_try <= now() or j.url <> i.url)))
    order by j.next_try nulls first limit 8
  ) select jsonb_agg(jsonb_build_object('id', id, 'url', url)) into v_images from todo;
  if v_images is null then return; end if;

  select net.http_post(url := regexp_replace(v_relay, '/api/push/send$', '/api/image-search/embed'),
    body := jsonb_build_object('images', v_images),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-relay-secret', v_secret),
    timeout_milliseconds := 58000) into v_req;
  insert into private.image_jobs as j (image_id, url, request_id, sent_at)
  select (e->>'id')::uuid, e->>'url', v_req, now() from jsonb_array_elements(v_images) e
  on conflict (image_id) do update set request_id = excluded.request_id, sent_at = excluded.sent_at, url = excluded.url,
    attempts = case when j.url = excluded.url then j.attempts else 0 end;
end $$;
revoke all on function private.image_index_tick() from public, anon, authenticated;

select cron.schedule('sawqy-image-index', '* * * * *', 'select private.image_index_tick()');

-- البحث: بصمة الصورة كاملة، ومعها عند الحاجة بصمة وسطها. يُؤخذ أعلى تطابق بين صور كل منتج، مع نفس قواعد الظهور والأسعار في search_products
create or replace function public.search_by_image(p_embeddings text[]) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare
  cfg jsonb := private.setting('image_search', '{}'::jsonb);
  v_q extensions.vector(768)[]; v_res jsonb;
  v_exact numeric := coalesce((cfg->>'exact')::numeric, 0.90);
  v_margin numeric := coalesce((cfg->>'margin')::numeric, 0.04);
  v_similar numeric := coalesce((cfg->>'similar')::numeric, 0.72);
begin
  if coalesce(array_length(p_embeddings, 1), 0) not between 1 and 2 or length(array_to_string(p_embeddings, '')) > 40000 then
    raise exception 'بيانات الصورة غير صالحة';
  end if;
  begin select array_agg(e::extensions.vector(768)) into v_q from unnest(p_embeddings) e;
  exception when others then raise exception 'بيانات الصورة غير صالحة'; end;

  with scored as (
    select v.product_id, max(1 - (v.embedding operator(extensions.<=>) q.e)) as score
    from private.image_vectors v cross join unnest(v_q) as q(e)
    join public.products p on p.id = v.product_id and p.status in ('active','out_of_stock')
    where v.model = cfg->>'model'
    group by v.product_id
  ), cards as (
    select s.score, p.id, p.slug, p.name, p.rating_avg, p.rating_count, bo.*
    from (select * from scored where score >= v_similar order by score desc limit 80) s
    join public.products p on p.id = s.product_id
    join lateral (
      select so.id as offer_id,
             greatest(so.price, coalesce(so.compare_at_price, 0)) as list_price,
             so.price - private.offer_discount(so.id, so.store_id, so.price) as final_price,
             (so.status = 'active' and coalesce(il.qty_available, 0) > 0) as in_stock
      from public.product_variants pv
      join public.seller_offers so on so.variant_id = pv.id
      join public.stores st on st.id = so.store_id and st.status = 'active'
      left join public.inventory_levels il on il.offer_id = so.id
      where pv.product_id = p.id and pv.is_active and so.status in ('active','out_of_stock')
      order by 4 desc, 3 asc, st.rating_avg desc
      limit 1) bo on true
  ), ranked as (
    select c.*, (c.score >= v_exact and c.score >= max(c.score) over () - v_margin) as is_exact,
           row_number() over (order by c.score desc, c.in_stock desc) as rn
    from cards c
  ), items as (
    select r.is_exact and r.rn <= 6 as ex, r.rn, jsonb_build_object(
        'id', r.id, 'slug', r.slug, 'name', r.name,
        'image', (select url from public.product_images i where i.product_id = r.id order by sort limit 1),
        'price', r.final_price,
        'original_price', case when r.list_price > r.final_price then r.list_price end,
        'discount_percent', case when r.list_price > r.final_price
                                 then round(100 * (r.list_price - r.final_price) / r.list_price)::int end,
        'rating', r.rating_avg, 'rating_count', r.rating_count,
        'in_stock', r.in_stock, 'offer_id', r.offer_id, 'score', round(r.score::numeric, 3)) as j
    from ranked r where r.rn <= 26
  )
  select jsonb_build_object(
    'exact',   coalesce(jsonb_agg(j order by rn) filter (where ex), '[]'::jsonb),
    'similar', coalesce(jsonb_agg(j order by rn) filter (where not ex), '[]'::jsonb))
  into v_res from items;
  return v_res;
end $$;
revoke all on function public.search_by_image(text[]) from public;
grant execute on function public.search_by_image(text[]) to anon, authenticated;
