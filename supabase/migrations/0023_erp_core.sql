-- 0023 — «محلي»: نظام إدارة المحل الواقعي للتاجر (الأساس)
-- المبدأ: بيانات التاجر الخاصة معزولة (erp_*) ولا تمس دفتر المنصة (ledger_*) ولا مخزونها إلا عبر التحويل (0026).

-- ---------- جداول ----------
create table public.erp_store_grants (               -- منح يدوي من الإدارة (تجربة 14 يومًا أو استثناء)
  store_id   uuid primary key references public.stores(id) on delete restrict,
  note       text check (char_length(note) <= 300),
  ends_at    timestamptz,                             -- null = بلا انتهاء
  granted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.erp_ops (                        -- السجل الإلحاقي: مصدر ما تُسقِطه الجداول المطبَّعة
  seq        bigint generated always as identity unique,
  id         uuid primary key,                       -- يولده الجهاز؛ التكرار يُتجاهل
  store_id   uuid not null references public.stores(id) on delete restrict,
  device_id  text not null check (char_length(device_id) between 1 and 64),
  type       text not null check (type in ('item_upsert','party_upsert','sale','sale_return','purchase','expense',
                'debt_payment','stock_adjust','transfer_out','transfer_in','transfer_reject','platform_sale')),
  payload    jsonb not null check (octet_length(payload::text) <= 65536),
  client_ts  timestamptz not null,
  server_ts  timestamptz not null default now(),
  skew       boolean not null default false,         -- انحراف ساعة الجهاز أكثر من 24 ساعة
  actor_id   uuid references public.profiles(id) on delete set null
);
create index erp_ops_store_seq_idx on public.erp_ops(store_id, seq);
create index erp_ops_actor_idx on public.erp_ops(actor_id);

create table public.erp_items (
  store_id  uuid not null references public.stores(id) on delete restrict,
  id        uuid not null,
  name      text not null check (char_length(name) between 1 and 160),
  barcode   text check (char_length(barcode) <= 64),
  unit      text not null default 'قطعة' check (char_length(unit) <= 20),
  price     numeric(14,2) not null default 0 check (price >= 0),
  cost      numeric(14,2) not null default 0 check (cost >= 0),
  min_qty   numeric(14,3) not null default 0 check (min_qty >= 0),
  linked_offer_id uuid references public.seller_offers(id) on delete set null,
  archived  boolean not null default false,
  version   int not null default 1,
  updated_at timestamptz not null default now(),
  primary key (store_id, id)
);
create index erp_items_offer_idx on public.erp_items(linked_offer_id);
create unique index erp_items_barcode_uidx on public.erp_items(store_id, barcode) where barcode is not null and not archived;

create table public.erp_parties (
  store_id uuid not null references public.stores(id) on delete restrict,
  id       uuid not null,
  name     text not null check (char_length(name) between 1 and 160),
  phone    text check (char_length(phone) <= 30),
  kind     text not null check (kind in ('customer','supplier')),
  primary key (store_id, id)
);

create table public.erp_docs (
  store_id  uuid not null references public.stores(id) on delete restrict,
  id        uuid not null,
  kind      text not null check (kind in ('sale','sale_return','purchase','expense','debt_payment','platform_sale')),
  ts        timestamptz not null,
  party_id  uuid,
  total     numeric(14,2) not null check (total >= 0),
  paid      numeric(14,2) not null default 0 check (paid >= 0),
  discount  numeric(14,2) not null default 0 check (discount >= 0),
  cogs      numeric(14,2) not null default 0,
  lines     jsonb not null default '[]'::jsonb,
  category  text check (char_length(category) <= 60),
  note      text check (char_length(note) <= 300),
  currency  char(3) not null default 'YER',
  op_id     uuid not null references public.erp_ops(id) on delete restrict,
  primary key (store_id, id)
);
create index erp_docs_store_ts_idx on public.erp_docs(store_id, ts desc);
create index erp_docs_op_idx on public.erp_docs(op_id);

create table public.erp_stock_moves (
  id       bigint generated always as identity primary key,
  store_id uuid not null references public.stores(id) on delete restrict,
  item_id  uuid not null,
  delta    numeric(14,3) not null,
  reason   text not null,
  op_id    uuid not null references public.erp_ops(id) on delete restrict,
  ts       timestamptz not null
);
create index erp_moves_item_idx on public.erp_stock_moves(store_id, item_id);
create index erp_moves_op_idx on public.erp_stock_moves(op_id);

create or replace function private.erp_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception 'سجلات «محلي» غير قابلة للتعديل أو الحذف؛ استخدم مستندًا عكسيًا' using errcode = '42501'; end $$;
create trigger trg_erp_ops_ro   before update or delete on public.erp_ops         for each row execute function private.erp_immutable();
create trigger trg_erp_docs_ro  before update or delete on public.erp_docs        for each row execute function private.erp_immutable();
create trigger trg_erp_moves_ro before update or delete on public.erp_stock_moves for each row execute function private.erp_immutable();

-- ---------- الأهلية: مفتاح عام + خطة تحوي "erp" أو منح يدوي ----------
-- القراءة تبقى متاحة لمن حصل على الميزة يومًا (حفظ بياناته)؛ الكتابة تتطلب تفعيلًا ساريًا + مهلة 7 أيام بعد الانتهاء.
create or replace function private.erp_can_read(p_store uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.erp_store_grants g where g.store_id = p_store)
      or exists (select 1 from public.store_subscriptions ss join public.subscription_plans sp on sp.id = ss.plan_id
                 where ss.store_id = p_store and sp.features ? 'erp')
$$;

create or replace function private.erp_can_write(p_store uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.setting('erp_enabled', 'true'::jsonb) = 'true'::jsonb, true)
     and (
       exists (select 1 from public.erp_store_grants g
               where g.store_id = p_store and (g.ends_at is null or g.ends_at + interval '7 days' > now()))
       or exists (select 1 from public.store_subscriptions ss join public.subscription_plans sp on sp.id = ss.plan_id
                  where ss.store_id = p_store and sp.features ? 'erp' and ss.ends_at + interval '7 days' > now())
     )
$$;

-- حالة الميزة للواجهة (مفتاح العام لا يُقرأ مباشرة من app_settings)
create or replace function public.erp_status(p_store uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_g public.erp_store_grants; v_end timestamptz;
begin
  perform private.require_user();
  if not private.store_perm(p_store, 'erp') then raise exception 'لا تملك صلاحية «محلي»' using errcode = '42501'; end if;
  select * into v_g from public.erp_store_grants where store_id = p_store;
  select max(ss.ends_at) into v_end from public.store_subscriptions ss join public.subscription_plans sp on sp.id = ss.plan_id
    where ss.store_id = p_store and sp.features ? 'erp';
  return jsonb_build_object(
    'global_enabled', coalesce(private.setting('erp_enabled', 'true'::jsonb) = 'true'::jsonb, true),
    'readable', private.erp_can_read(p_store),
    'writable', private.erp_can_write(p_store),
    'grant_ends_at', v_g.ends_at, 'grant_note', v_g.note, 'plan_ends_at', v_end);
end $$;

-- ---------- الصلاحيات (RLS) ----------
do $$ declare t text; begin
  foreach t in array array['erp_store_grants','erp_ops','erp_items','erp_parties','erp_docs','erp_stock_moves'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
grant select on public.erp_ops, public.erp_items, public.erp_parties, public.erp_docs, public.erp_stock_moves to authenticated;

do $$ declare t text; begin
  foreach t in array array['erp_ops','erp_items','erp_parties','erp_docs','erp_stock_moves'] loop
    execute format($f$create policy erp_read on public.%I for select to authenticated
      using ((select private.store_perm(store_id, 'erp')) and (select private.erp_can_read(store_id)))$f$, t);
  end loop;
end $$;
-- erp_store_grants: لا سياسات ⇒ لا وصول مباشر؛ الإدارة عبر دوال 0025

-- ---------- صلاحية «erp» لأعضاء الفريق ----------
create or replace function public.invite_store_member(p_store uuid, p_email text, p_role public.store_member_role, p_permissions text[])
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  if not private.is_store_manager(p_store) then raise exception 'لا تملك صلاحية' using errcode = '42501'; end if;
  if p_role = 'owner' then raise exception 'لا يمكن منح دور المالك'; end if;
  if p_permissions is null or not p_permissions <@ array['orders','products','inventory','pricing','finance','stories','erp'] then
    raise exception 'صلاحيات غير صالحة';
  end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then raise exception 'لا يوجد مستخدم بهذا البريد، اطلب منه التسجيل أولًا'; end if;
  insert into public.store_members (store_id, user_id, role, permissions)
  values (p_store, v_user, p_role, p_permissions)
  on conflict (store_id, user_id) do update set role = excluded.role, permissions = excluded.permissions, is_active = true;
  perform private.notify(v_user, 'أُضفت إلى فريق متجر', (select name from public.stores where id = p_store), '/merchant', 'store');
end $$;

insert into public.app_settings (key, value) values ('erp_enabled', 'true'::jsonb) on conflict (key) do nothing;

grant execute on function public.erp_status(uuid), public.invite_store_member(uuid, text, public.store_member_role, text[]) to authenticated;
-- ملاحظة: erp_can_read/erp_can_write تُستدعى من سياسات RLS بصلاحية المستخدم فتبقى قابلة للتنفيذ (كما store_perm)
revoke execute on function private.erp_immutable() from anon, authenticated, public;
