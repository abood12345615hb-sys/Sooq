-- 0022: إشعارات جماعية/فردية من الإدارة للعملاء والتجار (داخل المنصة + إشعار الجهاز تلقائيًا)

create table if not exists public.broadcasts (
  id          bigint generated always as identity primary key,
  audience    text not null check (audience in ('all', 'customers', 'merchants', 'user', 'store')),
  target_user uuid references public.profiles(id) on delete set null,
  target_store uuid references public.stores(id) on delete set null,
  title       text not null check (char_length(title) between 2 and 120),
  body        text check (char_length(body) <= 1000),
  link        text check (link is null or link ~ '^/[^/\\]'),
  recipients  int not null default 0,
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);
alter table public.broadcasts enable row level security;
alter table public.broadcasts force row level security;
revoke all on public.broadcasts from anon, authenticated;
grant select on public.broadcasts to authenticated;
drop policy if exists broadcasts_admin_read on public.broadcasts;
create policy broadcasts_admin_read on public.broadcasts for select to authenticated using ((select private.is_admin()));
create index if not exists broadcasts_created_idx on public.broadcasts (created_at desc);
drop trigger if exists trg_audit_broadcasts on public.broadcasts;
create trigger trg_audit_broadcasts after insert on public.broadcasts for each row execute function private.audit_row();

-- مستلمو كل فئة (دالة داخلية)
create or replace function private.broadcast_recipients(p_audience text, p_user uuid, p_store uuid)
returns table (user_id uuid) language sql stable security definer set search_path = '' as $$
  with merchants as (
    select distinct m.user_id from public.store_members m join public.stores s on s.id = m.store_id
    where m.is_active and s.status = 'active'
  )
  select p.id from public.profiles p
  where p.status = 'active' and case p_audience
    when 'all'       then true
    when 'customers' then p.id not in (select user_id from merchants)
    when 'merchants' then p.id in (select user_id from merchants)
    when 'user'      then p.id = p_user
    when 'store'     then p.id in (select m.user_id from public.store_members m where m.store_id = p_store and m.is_active)
    else false end
$$;
revoke all on function private.broadcast_recipients(text, uuid, uuid) from public, anon, authenticated;

-- عدد المستلمين للمعاينة قبل الإرسال
create or replace function public.admin_broadcast_count(p_audience text, p_user uuid default null, p_store uuid default null)
returns int language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  return (select count(*) from private.broadcast_recipients(p_audience, p_user, p_store));
end $$;

-- بحث عن مستخدم أو متجر لتحديد مستلم واحد
create or replace function public.admin_broadcast_search(p_kind text, p_q text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q text := '%' || replace(replace(replace(left(trim(coalesce(p_q, '')), 60), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  if not private.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  if length(trim(coalesce(p_q, ''))) < 2 then return '[]'::jsonb; end if;
  if p_kind = 'store' then
    return coalesce((select jsonb_agg(x) from (
      select s.id, s.name, s.slug as sub,
             (select count(*) from public.store_members m where m.store_id = s.id and m.is_active) as members
      from public.stores s where s.name ilike q or s.slug ilike q order by s.name limit 10) x), '[]'::jsonb);
  end if;
  return coalesce((select jsonb_agg(x) from (
    select p.id, coalesce(nullif(p.full_name, ''), u.email, p.phone) as name, coalesce(u.email, p.phone) as sub,
           exists (select 1 from public.store_members m where m.user_id = p.id and m.is_active) as is_merchant
    from public.profiles p left join auth.users u on u.id = p.id
    where p.full_name ilike q or u.email ilike q or p.phone ilike q
    order by p.full_name nulls last limit 10) x), '[]'::jsonb);
end $$;

-- الإرسال: يُنشئ إشعارًا داخل المنصة لكل مستلم، ويتحول تلقائيًا لإشعار جهاز لمن فعّل الإشعارات
create or replace function public.admin_broadcast(p_audience text, p_title text, p_body text default null, p_link text default null,
                                                  p_user uuid default null, p_store uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id bigint; v_n int; v_title text := trim(coalesce(p_title, '')); v_body text := nullif(trim(coalesce(p_body, '')), '');
        v_link text := nullif(trim(coalesce(p_link, '')), '');
begin
  if not private.is_admin() then raise exception 'غير مصرح' using errcode = '42501'; end if;
  if p_audience not in ('all', 'customers', 'merchants', 'user', 'store') then raise exception 'فئة غير صالحة'; end if;
  if p_audience = 'user' and p_user is null then raise exception 'اختر المستخدم'; end if;
  if p_audience = 'store' and p_store is null then raise exception 'اختر المتجر'; end if;
  if char_length(v_title) not between 2 and 120 then raise exception 'العنوان بين 2 و120 حرفًا'; end if;
  if char_length(coalesce(v_body, '')) > 1000 then raise exception 'النص أطول من 1000 حرف'; end if;
  if v_link is not null and v_link !~ '^/[^/\\]' then raise exception 'الرابط يجب أن يكون داخليًا ويبدأ بـ /'; end if;
  -- حماية من التكرار: إشعار جماعي واحد كل 30 ثانية لكل مشرف
  if p_audience in ('all', 'customers', 'merchants') and exists (
       select 1 from public.broadcasts where created_by = auth.uid() and audience in ('all', 'customers', 'merchants')
       and created_at > now() - interval '30 seconds') then
    raise exception 'انتظر قليلًا قبل إرسال إشعار جماعي آخر';
  end if;

  insert into public.broadcasts (audience, target_user, target_store, title, body, link, created_by)
  values (p_audience, case when p_audience = 'user' then p_user end, case when p_audience = 'store' then p_store end,
          v_title, v_body, v_link, auth.uid())
  returning id into v_id;

  insert into public.notifications (user_id, title, body, link, kind, dedupe_key)
  select r.user_id, v_title, v_body, v_link, 'broadcast', 'bc:' || v_id || ':' || r.user_id
  from private.broadcast_recipients(p_audience, p_user, p_store) r
  on conflict (dedupe_key) do nothing;
  get diagnostics v_n = row_count;

  update public.broadcasts set recipients = v_n where id = v_id;
  return jsonb_build_object('id', v_id, 'recipients', v_n);
end $$;

revoke all on function public.admin_broadcast_count(text, uuid, uuid) from public, anon;
revoke all on function public.admin_broadcast_search(text, text) from public, anon;
revoke all on function public.admin_broadcast(text, text, text, text, uuid, uuid) from public, anon;
grant execute on function public.admin_broadcast_count(text, uuid, uuid) to authenticated;
grant execute on function public.admin_broadcast_search(text, text) to authenticated;
grant execute on function public.admin_broadcast(text, text, text, text, uuid, uuid) to authenticated;
