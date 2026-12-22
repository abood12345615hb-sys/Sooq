-- 0025 — «محلي»: التفعيل والإيقاف والمنح من لوحة إدارة سوقي

alter table public.erp_store_grants add column if not exists revoked_at timestamptz;

-- الإلغاء اليدوي يوقف الكتابة فورًا (دون مهلة الـ7 أيام)، وتبقى القراءة
create or replace function private.erp_can_write(p_store uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.setting('erp_enabled', 'true'::jsonb) = 'true'::jsonb, true)
     and (
       exists (select 1 from public.erp_store_grants g
               where g.store_id = p_store and g.revoked_at is null
                 and (g.ends_at is null or g.ends_at + interval '7 days' > now()))
       or exists (select 1 from public.store_subscriptions ss join public.subscription_plans sp on sp.id = ss.plan_id
                  where ss.store_id = p_store and sp.features ? 'erp' and ss.ends_at + interval '7 days' > now())
     )
$$;

create or replace function public.admin_set_erp_global(p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  insert into public.app_settings (key, value) values ('erp_enabled', to_jsonb(p_enabled))
  on conflict (key) do update set value = excluded.value, updated_at = now();
  insert into public.audit_logs (actor_id, action, entity, entity_id, new_data)
  values (auth.uid(), 'erp_global', 'app_settings', 'erp_enabled', jsonb_build_object('enabled', p_enabled));
end $$;

-- منح/تمديد (تجربة 14 يومًا مثلًا: p_days = 14؛ null = بلا انتهاء)
create or replace function public.admin_grant_erp(p_store uuid, p_note text, p_days int)
returns void language plpgsql security definer set search_path = '' as $$
declare v_end timestamptz := case when p_days is null then null else now() + make_interval(days => p_days) end;
begin
  perform private.require_admin();
  if p_days is not null and p_days not between 1 and 3650 then raise exception 'مدة غير صالحة'; end if;
  if not exists (select 1 from public.stores where id = p_store) then raise exception 'المتجر غير موجود'; end if;
  insert into public.erp_store_grants (store_id, note, ends_at, granted_by) values (p_store, left(p_note, 300), v_end, auth.uid())
  on conflict (store_id) do update set note = excluded.note, ends_at = excluded.ends_at, granted_by = excluded.granted_by, revoked_at = null;
  insert into public.audit_logs (actor_id, action, entity, entity_id, new_data)
  values (auth.uid(), 'erp_grant', 'stores', p_store::text, jsonb_build_object('days', p_days, 'note', left(p_note, 300)));
  perform private.notify_store(p_store, 'تفعيل «محلي»', 'تم تفعيل نظام إدارة المحل لمتجرك', '/merchant/erp');
end $$;

create or replace function public.admin_revoke_erp(p_store uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.erp_store_grants set revoked_at = now() where store_id = p_store;
  insert into public.audit_logs (actor_id, action, entity, entity_id) values (auth.uid(), 'erp_revoke', 'stores', p_store::text);
end $$;

-- عدّادات استخدام فقط؛ لا محتوى مالي للتاجر إطلاقًا
create or replace function public.admin_erp_usage()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'global_enabled', coalesce(private.setting('erp_enabled', 'true'::jsonb) = 'true'::jsonb, true),
    'stores', coalesce((
      select jsonb_agg(jsonb_build_object(
        'store_id', s.id, 'name', s.name, 'readable', private.erp_can_read(s.id), 'writable', private.erp_can_write(s.id),
        'grant_ends_at', g.ends_at, 'grant_revoked', g.revoked_at is not null, 'grant_note', g.note,
        'ops', coalesce(o.n, 0), 'last_sync', o.last) order by s.name)
      from public.stores s
      left join public.erp_store_grants g on g.store_id = s.id
      left join lateral (select count(*) n, max(server_ts) last from public.erp_ops where store_id = s.id) o on true
      where s.status in ('active','pending','suspended')), '[]'::jsonb));
end $$;

grant execute on function public.admin_set_erp_global(boolean), public.admin_grant_erp(uuid, text, int),
  public.admin_revoke_erp(uuid), public.admin_erp_usage() to authenticated;
