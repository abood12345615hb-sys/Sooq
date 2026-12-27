-- تطبيق الجوال: روابط التنزيل من لوحة الإدارة، واكتشاف النسخة الجديدة وإشعار المستخدمين
insert into public.app_settings (key, value) values
  ('public_app_links', '{"play":"","appstore":"","external":""}'::jsonb), ('app_release', '{}'::jsonb), ('app_release_notify', 'true'::jsonb) on conflict (key) do nothing;

create or replace function private.guard_app_links() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if jsonb_typeof(new.value) <> 'object' or char_length(new.value::text) > 1500 then raise exception 'روابط التطبيق غير صالحة'; end if;
  if coalesce(new.value->>'play', '') !~ '^(https://play\.google\.com/store/apps/details\?id=[A-Za-z0-9._]{3,150}(&[A-Za-z0-9_=&.%-]{0,200})?)?$' then raise exception 'رابط Google Play غير صحيح. مثال: https://play.google.com/store/apps/details?id=com.suoqi.app'; end if;
  if coalesce(new.value->>'appstore', '') !~ '^(https://apps\.apple\.com/[A-Za-z0-9._~/?=&%-]{3,})?$' then raise exception 'رابط App Store غير صحيح. يبدأ بـ https://apps.apple.com/'; end if;
  if char_length(coalesce(new.value->>'external', '')) > 500 or coalesce(new.value->>'external', '') !~ '^(https://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:[0-9]+)?(/[^[:space:]"''<>\\]*)?)?$' then raise exception 'الرابط الخارجي غير صحيح. يبدأ بـ https://'; end if;
  new.value := jsonb_build_object('play', coalesce(new.value->>'play', ''), 'appstore', coalesce(new.value->>'appstore', ''), 'external', coalesce(new.value->>'external', ''));
  return new;
end $$;
create trigger trg_guard_app_links before insert or update on public.app_settings for each row when (new.key = 'public_app_links') execute function private.guard_app_links();

-- آخر طلب أُرسل للموقع لمعرفة أحدث نسخة (صف واحد)
create table private.app_release_poll (one boolean primary key default true check (one), request_id bigint, asked_at timestamptz);
insert into private.app_release_poll values (true, null, null);

/** نسخة أحدث فقط تُسجَّل وتُشعَر. أول نسخة تُسجَّل بلا إشعار لأنها ليست تحديثًا */
create or replace function private.app_release_seen(p jsonb) returns int
language plpgsql security definer set search_path to '' as $$
declare v_old jsonb; v_code int; v_n int := 0;
begin
  if coalesce(p->>'code', '') !~ '^[0-9]{1,9}$' or coalesce(p->>'version', '') !~ '^[0-9]+(\.[0-9]+){1,3}$' then return 0; end if;
  v_code := (p->>'code')::int;
  select value into v_old from public.app_settings where key = 'app_release' for update;
  if v_code <= coalesce((v_old->>'code')::int, 0) then return 0; end if;
  update public.app_settings set value = jsonb_build_object('code', v_code, 'version', p->>'version', 'date', left(coalesce(p->>'date', ''), 40), 'seen_at', now()) where key = 'app_release';
  if v_old ? 'code' and private.setting('app_release_notify', 'true'::jsonb) = 'true'::jsonb then
    insert into public.notifications (user_id, title, body, link, kind, dedupe_key)
    select id, 'تحديث جديد لتطبيق سوقي ' || (p->>'version'), coalesce(nullif(left(trim(p->>'notes'), 300), ''), 'نزّل النسخة الأحدث الآن'), '/download', 'service', 'app:' || v_code || ':' || id
    from public.profiles where status = 'active' on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count;
  end if;
  return v_n;
end $$;

/** كل خمس دقائق: يقرأ رد الطلب السابق ثم يسأل من جديد */
create or replace function private.app_release_tick() returns void
language plpgsql security definer set search_path to '' as $$
declare s private.app_release_poll; r record; v_relay text; v_req bigint;
begin
  select * into s from private.app_release_poll where one for update skip locked;
  if not found then return; end if;
  if s.request_id is not null then
    select status_code, content into r from net._http_response where id = s.request_id;
    if found and r.status_code = 200 then
      begin perform private.app_release_seen(r.content::jsonb->'release'); exception when others then raise log 'app_release_tick: %', sqlerrm; end;
    end if;
  end if;
  if s.asked_at > now() - interval '4 minutes' then
    if s.request_id is not null and r.status_code is not null then update private.app_release_poll set request_id = null; end if;
    return;
  end if;
  v_relay := private.setting('notify', '{}'::jsonb)->'push'->>'relay_url';
  if coalesce(v_relay, '') !~ '^https://[^/]+/api/push/send$' then return; end if;
  select net.http_get(url := regexp_replace(v_relay, '/api/push/send$', '/api/app'), timeout_milliseconds := 10000) into v_req;
  update private.app_release_poll set request_id = v_req, asked_at = now();
end $$;
revoke all on function private.guard_app_links(), private.app_release_seen(jsonb), private.app_release_tick() from public, anon, authenticated;
revoke all on private.app_release_poll from public, anon, authenticated;
alter table private.app_release_poll enable row level security;
select cron.schedule('sawqy-app-release', '* * * * *', 'select private.app_release_tick()');
