-- أساس العمولة اختياري، المحافظ تُضاف وتُحذف من الإدارة، والدردشة بين العميل و«البائع»

-- ===== 1) أساس العمولة عند تخفيض التاجر لسعره: discounted = السعر المخفّض (الحالي)، original = السعر الأصلي. وفي الحالتين قبل كود الخصم =====
insert into public.app_settings (key, value) values ('commission_base', '"discounted"'::jsonb) on conflict (key) do nothing;
alter table public.sub_orders add column if not exists commission_base text not null default 'discounted' check (commission_base in ('discounted', 'original'));
do $$
declare d text; t text;
begin
  d := pg_get_functiondef('private.compute_cart(uuid,text,smallint,text)'::regprocedure);
  t := 'least(round(coalesce(s.subtotal,0) * s.commission_rate / 100, 2), coalesce(s.subtotal,0) - s.store_coupon) as commission';
  if position(t in d) = 0 or position('sum(line_total) filter (where ok) as subtotal,' in d) = 0 or position('''commission'', s.commission,' in d) = 0
     or position('#>> ''{}'';' || chr(10) || 'begin' in d) = 0 then raise exception 'compute_cart تغيّرت'; end if;
  d := replace(d, t, 'least(round(coalesce(case when v_base = ''original'' then s.gross_subtotal else s.subtotal end,0) * s.commission_rate / 100, 2), coalesce(s.subtotal,0) - s.store_coupon) as commission');
  d := replace(d, 'sum(line_total) filter (where ok) as subtotal,', 'sum(line_total) filter (where ok) as subtotal, sum(unit_price * qty) filter (where ok) as gross_subtotal,');
  d := replace(d, '''commission'', s.commission,', '''commission'', s.commission, ''commission_base'', v_base,');
  execute replace(d, '#>> ''{}'';' || chr(10) || 'begin', '#>> ''{}'';' || chr(10) || '  v_base text := case when private.setting(''commission_base'', ''"discounted"''::jsonb) #>> ''{}'' = ''original'' then ''original'' else ''discounted'' end;' || chr(10) || 'begin');

  d := pg_get_functiondef('public.place_order(uuid,text,text,uuid,text,text,integer,integer,text)'::regprocedure);
  if position('commission_rate, commission_amount, merchant_net)' in d) = 0 or position('(s->>''commission'')::numeric, (s->>''merchant_net'')::numeric)' in d) = 0 then raise exception 'place_order تغيّرت'; end if;
  d := replace(d, 'commission_rate, commission_amount, merchant_net)', 'commission_rate, commission_amount, merchant_net, commission_base)');
  execute replace(d, '(s->>''commission'')::numeric, (s->>''merchant_net'')::numeric)', '(s->>''commission'')::numeric, (s->>''merchant_net'')::numeric, coalesce(s->>''commission_base'', ''discounted''))');
end $$;

/** نصيب المنتج من العمولة يتبع الأساس الذي حُسبت به وقت الطلب، فلا يتأثر المرتجع بتغيير الإعداد */
create or replace function private.return_net(p_return uuid) returns numeric
language sql stable security definer set search_path to '' as $$
  select round((l.gross - case when so.store_coupon_discount > 0 then i.coupon_discount else 0 end
                - so.commission_amount * case when so.commission_base = 'original'
                    then i.unit_price * i.qty / nullif((select sum(x.unit_price * x.qty) from public.order_items x where x.sub_order_id = so.id), 0)
                    else l.gross / nullif(so.subtotal, 0) end) * r.qty / nullif(i.qty, 0), 2)
  from public.returns r join public.sub_orders so on so.id = r.sub_order_id join public.order_items i on i.id = r.order_item_id
  cross join lateral (select i.line_total + i.coupon_discount as gross) l
  where r.id = p_return
$$;

-- ===== 2) المحافظ: الحذف يخفيها عن العميل ويُبقي اسمها للطلبات السابقة. الخادم يفحص شكل القائمة عند الحفظ =====
create or replace function private.guard_payment_methods() returns trigger
language plpgsql security definer set search_path to '' as $$
declare e jsonb; v_old jsonb;
begin
  if jsonb_typeof(new.value) <> 'array' or jsonb_array_length(new.value) not between 1 and 40 then raise exception 'قائمة طرق الدفع غير صالحة'; end if;
  for e in select * from jsonb_array_elements(new.value) loop
    if coalesce(e->>'key', '') !~ '^[a-z_]{2,20}$' or char_length(trim(coalesce(e->>'label', ''))) not between 2 and 40 or char_length(coalesce(e->>'account', '')) > 80 then
      raise exception 'اكتب اسمًا من حرفين إلى 40 حرفًا لكل محفظة';
    end if;
  end loop;
  if (select count(distinct x->>'key') from jsonb_array_elements(new.value) x) <> jsonb_array_length(new.value) then raise exception 'طريقة دفع مكررة'; end if;
  if (select count(distinct lower(trim(x->>'label'))) from jsonb_array_elements(new.value) x where not coalesce((x->>'deleted')::boolean, false))
     <> (select count(*) from jsonb_array_elements(new.value) x where not coalesce((x->>'deleted')::boolean, false)) then raise exception 'يوجد محفظتان بالاسم نفسه'; end if;
  if exists (select 1 from jsonb_array_elements(new.value) x where coalesce((x->>'deleted')::boolean, false) and coalesce((x->>'enabled')::boolean, false)) then raise exception 'المحفظة المحذوفة لا تكون مفعّلة'; end if;
  if tg_op = 'UPDATE' then
    -- لا تختفي محفظة من السجل ما دام عليها طلب، حتى يبقى اسمها في الفواتير
    select old.value into v_old;
    if jsonb_typeof(v_old) = 'array' and exists (select 1 from jsonb_array_elements(v_old) o where not exists (select 1 from jsonb_array_elements(new.value) x where x->>'key' = o->>'key')
         and (exists (select 1 from public.orders where payment_channel = o->>'key') or exists (select 1 from public.global_orders where payment_channel = o->>'key'))) then
      raise exception 'هذه المحفظة مستخدمة في طلبات سابقة. حدّث الصفحة ثم احذفها من جديد';
    end if;
  end if;
  return new;
end $$;
revoke all on function private.guard_payment_methods() from public, anon, authenticated;
create trigger trg_guard_payment_methods before insert or update on public.app_settings for each row when (new.key = 'public_payment_methods') execute function private.guard_payment_methods();

-- ===== 3) الدردشة: العميل يرى «البائع» فقط، والتاجر يرى الاسم الأول للعميل فقط =====
create table public.chats (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  store_id     uuid not null references public.stores (id) on delete restrict,
  product_id   uuid not null references public.products (id) on delete restrict,
  user_unread  int not null default 0,
  store_unread int not null default 0,
  last_body    text,
  last_at      timestamptz not null default now(),
  is_blocked   boolean not null default false,   -- أوقفها المتجر أو الإدارة
  reported_at  timestamptz,
  created_at   timestamptz not null default now(),
  unique (user_id, store_id, product_id)
);
create index chats_store_idx on public.chats (store_id, last_at desc);
create index chats_user_idx on public.chats (user_id, last_at desc);
create index chats_product_idx on public.chats (product_id);
create index chats_reported_idx on public.chats (reported_at desc) where reported_at is not null;
create table public.chat_messages (
  id         bigint generated always as identity primary key,
  chat_id    uuid not null references public.chats (id) on delete cascade,
  sender     text not null check (sender in ('customer', 'store')),
  author_id  uuid references public.profiles (id) on delete set null,
  body       text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index chat_messages_chat_idx on public.chat_messages (chat_id, id desc);
create index chat_messages_author_idx on public.chat_messages (author_id);
alter table public.chats enable row level security;
alter table public.chat_messages enable row level security;
-- لا قراءة مباشرة إطلاقًا: صف المحادثة يحمل معرّف المتجر الذي يجب ألا يصل للعميل
revoke all on public.chats, public.chat_messages from anon, authenticated;

/** دور المستخدم في المحادثة: customer أو store أو staff (للبلاغات فقط)، وإلا null */
create or replace function private.chat_role(c public.chats) returns text
language sql stable security definer set search_path to '' as $$
  select case when c.user_id = auth.uid() and private.is_active_user() then 'customer'
              when private.store_perm(c.store_id, 'products') then 'store'
              when c.reported_at is not null and private.is_staff() then 'staff' end
$$;
revoke all on function private.chat_role(public.chats) from public, anon, authenticated;

create or replace function public.chat_open(p_offer uuid) returns uuid
language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := private.require_user(); v_store uuid; v_product uuid; v_id uuid;
begin
  select so.store_id, pv.product_id into v_store, v_product from public.seller_offers so join public.product_variants pv on pv.id = so.variant_id
    join public.stores s on s.id = so.store_id join public.products p on p.id = pv.product_id
  where so.id = p_offer and s.status = 'active' and p.status in ('active','out_of_stock') and so.status in ('active','out_of_stock');
  if v_store is null then raise exception 'هذا المنتج غير متاح حاليًا'; end if;
  if exists (select 1 from public.store_members where store_id = v_store and user_id = v_uid and is_active) then raise exception 'هذا المنتج من متجرك'; end if;
  insert into public.chats (user_id, store_id, product_id) values (v_uid, v_store, v_product)
  on conflict (user_id, store_id, product_id) do update set product_id = excluded.product_id returning id into v_id;
  return v_id;
end $$;

create or replace function public.chat_send(p_chat uuid, p_body text) returns bigint
language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := private.require_user(); c public.chats; v_role text; v_body text := trim(coalesce(p_body, '')); v_id bigint; v_name text;
begin
  select * into c from public.chats where id = p_chat for update;
  v_role := private.chat_role(c);
  if c.id is null or v_role is null or v_role = 'staff' then raise exception 'المحادثة غير موجودة' using errcode = 'P0002'; end if;
  if char_length(v_body) not between 1 and 1000 then raise exception 'اكتب رسالة حتى 1000 حرف'; end if;
  if c.is_blocked then raise exception 'أُوقفت هذه المحادثة'; end if;
  if v_role = 'store' and not exists (select 1 from public.chat_messages where chat_id = c.id) then raise exception 'يبدأ العميل المحادثة'; end if;
  if v_role = 'store' and (select status from public.stores where id = c.store_id) <> 'active' then raise exception 'المتجر غير نشط'; end if;
  insert into public.chat_messages (chat_id, sender, author_id, body) values (c.id, v_role, v_uid, v_body) returning id into v_id;
  update public.chats set last_body = left(v_body, 120), last_at = now(),
    user_unread = case when v_role = 'store' then user_unread + 1 else 0 end, store_unread = case when v_role = 'customer' then store_unread + 1 else 0 end where id = c.id;
  -- إشعار واحد حتى تُقرأ الرسائل، لا إشعار مع كل رسالة
  select name into v_name from public.products where id = c.product_id;
  if v_role = 'store' and c.user_unread = 0 then
    perform private.notify(c.user_id, 'رد من البائع', left('بخصوص ' || v_name || ': ' || v_body, 200), '/account/chats/' || c.id, 'chat');
  elsif v_role = 'customer' and c.store_unread = 0 then
    insert into public.notifications (user_id, title, body, link, kind)
    select sm.user_id, 'رسالة من عميل', left('بخصوص ' || v_name || ': ' || v_body, 200), '/merchant/chats?c=' || c.id, 'chat'
    from public.store_members sm where sm.store_id = c.store_id and sm.is_active and (sm.role in ('owner','manager') or 'products' = any(sm.permissions));
  end if;
  return v_id;
end $$;

/** قائمة المحادثات: محادثاتي كعميل، أو محادثات متجر، أو البلاغات (للإدارة) */
create or replace function public.chat_list(p_store uuid default null, p_reported boolean default false) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_uid uuid := private.require_user();
begin
  if p_reported and not private.is_staff() then raise exception 'لا تملك صلاحية' using errcode = '42501'; end if;
  if not p_reported and p_store is not null and not private.store_perm(p_store, 'products') then raise exception 'لا تملك صلاحية' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'last', c.last_body, 'at', c.last_at, 'blocked', c.is_blocked,
      'unread', case when p_reported then 0 when p_store is null then c.user_unread else c.store_unread end,
      'with', case when p_reported then (select name from public.stores where id = c.store_id) when p_store is null then 'البائع' else split_part(coalesce((select full_name from public.profiles where id = c.user_id), 'عميل'), ' ', 1) end,
      'product', jsonb_build_object('name', p.name, 'slug', p.slug, 'image', (select url from public.product_images i where i.product_id = p.id order by sort limit 1))) order by c.last_at desc)
    from (select * from public.chats x where x.last_body is not null and case when p_reported then x.reported_at is not null when p_store is null then x.user_id = v_uid else x.store_id = p_store end
          order by x.last_at desc limit 100) c join public.products p on p.id = c.product_id), '[]'::jsonb);
end $$;

create or replace function public.chat_messages_get(p_chat uuid, p_after bigint default 0) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := private.require_user(); c public.chats; v_role text; v jsonb;
begin
  select * into c from public.chats where id = p_chat;
  v_role := private.chat_role(c);
  if c.id is null or v_role is null then raise exception 'المحادثة غير موجودة' using errcode = 'P0002'; end if;
  if v_role = 'customer' and c.user_unread > 0 then update public.chats set user_unread = 0 where id = c.id;
  elsif v_role = 'store' and c.store_unread > 0 then update public.chats set store_unread = 0 where id = c.id; end if;
  select jsonb_build_object('role', v_role, 'blocked', c.is_blocked, 'reported', c.reported_at is not null,
    'with', case v_role when 'customer' then 'البائع' when 'store' then split_part(coalesce((select full_name from public.profiles where id = c.user_id), 'عميل'), ' ', 1) else (select name from public.stores where id = c.store_id) end,
    'product', (select jsonb_build_object('name', p.name, 'slug', p.slug, 'image', (select url from public.product_images i where i.product_id = p.id order by sort limit 1)) from public.products p where p.id = c.product_id),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'sender', m.sender, 'body', m.body, 'at', m.created_at) order by m.id)
      from (select * from public.chat_messages where chat_id = c.id and id > coalesce(p_after, 0) order by id desc limit 200) m), '[]'::jsonb)) into v;
  return v;
end $$;

/** إيقاف المحادثة من المتجر، أو بلاغ من أي طرف فتراجعه الإدارة */
create or replace function public.chat_flag(p_chat uuid, p_action text) returns void
language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := private.require_user(); c public.chats; v_role text;
begin
  select * into c from public.chats where id = p_chat for update;
  v_role := private.chat_role(c);
  if c.id is null or v_role is null then raise exception 'المحادثة غير موجودة' using errcode = 'P0002'; end if;
  if p_action = 'report' and v_role <> 'staff' then
    if c.reported_at is null then
      update public.chats set reported_at = now() where id = c.id;
      insert into public.notifications (user_id, title, body, link, kind) select ur.user_id, 'بلاغ على محادثة', null, '/admin/support?tab=chats', 'admin' from public.user_roles ur where ur.role in ('super_admin','admin','support');
    end if;
  elsif p_action in ('block','unblock') and v_role in ('store','staff') then update public.chats set is_blocked = (p_action = 'block') where id = c.id;
  elsif p_action = 'resolve' and v_role = 'staff' then update public.chats set reported_at = null where id = c.id;
  else raise exception 'إجراء غير مسموح'; end if;
end $$;
revoke all on function public.chat_open(uuid), public.chat_send(uuid, text), public.chat_list(uuid, boolean), public.chat_messages_get(uuid, bigint), public.chat_flag(uuid, text) from public, anon;
grant execute on function public.chat_open(uuid), public.chat_send(uuid, text), public.chat_list(uuid, boolean), public.chat_messages_get(uuid, bigint), public.chat_flag(uuid, text) to authenticated;
do $$
declare d text := pg_get_functiondef('private.check_request()'::regprocedure); t text := '      (''global_submit'',         10, interval ''1 hour''),';
begin
  if position(t in d) = 0 then raise exception 'check_request تغيّرت'; end if;
  execute replace(d, t, t || chr(10) || '      (''chat_open'',             30, interval ''1 hour''),' || chr(10) || '      (''chat_send'',             30, interval ''2 minutes''),');
end $$;
