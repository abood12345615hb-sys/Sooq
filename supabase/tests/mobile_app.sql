\set ON_ERROR_STOP on
begin;
do $$
declare n int; bad text; q text;
begin
  -- الروابط
  update app_settings set value='{"play":"https://play.google.com/store/apps/details?id=com.suoqi.app","appstore":"https://apps.apple.com/ye/app/id123","external":"https://example.com/app","x":1}' where key='public_app_links';
  if (select value ? 'x' from app_settings where key='public_app_links') then raise exception 'فشل: حقل زائد'; end if;
  foreach bad in array array['{"play":"http://play.google.com/store/apps/details?id=a.b"}','{"play":"https://evil.com/?https://play.google.com/store/apps/details?id=a.b"}','{"appstore":"javascript:alert(1)"}','{"external":"javascript:alert(1)"}','{"external":"http://a.com"}','{"external":"https://a.com/\"><script>"}','[]'] loop
    begin update app_settings set value=bad::jsonb where key='public_app_links'; raise exception 'فشل: قُبل %',bad; exception when others then if sqlerrm like 'فشل%' then raise; end if; end;
  end loop;
  -- النسخ
  update app_settings set value='{}' where key='app_release';
  if private.app_release_seen('{"code":1,"version":"1.0.0"}')<>0 then raise exception 'فشل: إشعار لأول نسخة'; end if;
  select count(*) into n from profiles where status='active';
  if private.app_release_seen('{"code":102,"version":"1.0.2","notes":"  "}')<>n then raise exception 'فشل: لم يصل الجميع'; end if;
  if private.app_release_seen('{"code":102,"version":"1.0.2"}')<>0 or private.app_release_seen('{"code":5,"version":"0.9"}')<>0 then raise exception 'فشل: تكرار أو نسخة أقدم'; end if;
  if private.app_release_seen('{"code":"9999; drop","version":"2.0"}')<>0 or private.app_release_seen(null)<>0 then raise exception 'فشل: بيانات تالفة'; end if;
  update app_settings set value='false' where key='app_release_notify';
  if private.app_release_seen('{"code":103,"version":"1.0.3"}')<>0 then raise exception 'فشل: أُرسل والإشعار متوقف'; end if;
  update app_settings set value='true' where key='app_release_notify';
  -- الدورة كاملة عبر الرد المخزّن
  update app_settings set value='{"push":{"relay_url":"https://x.test/api/push/send"}}' where key='notify';
  update private.app_release_poll set request_id=null, asked_at=null; perform private.app_release_tick();
  if (select request_id from private.app_release_poll) is null then raise exception 'فشل: لم يُرسل الطلب'; end if;
  insert into net._http_response(id,status_code,content) select request_id,200,'{"links":{},"release":{"code":104,"version":"1.0.4","notes":"تحسين السرعة"}}' from private.app_release_poll;
  perform private.app_release_tick();
  if (select value->>'code' from app_settings where key='app_release')<>'104' or (select count(*) from notifications where dedupe_key like 'app:104:%' and body='تحسين السرعة' and link='/download')<>n then raise exception 'فشل: الدورة'; end if;
  perform private.app_release_tick(); if (select count(*) from notifications where dedupe_key like 'app:104:%')<>n then raise exception 'فشل: تكرار'; end if;
end $$;
-- الصلاحيات من حساب عميل مباشرة
set local role authenticated; select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-0000000000c1","role":"authenticated"}',true);
do $$ declare n int; begin
  update public.app_settings set value='{"external":"https://evil.com"}' where key='public_app_links'; get diagnostics n=row_count; if n<>0 then raise exception 'فشل: عميل غيّر الروابط'; end if;
  begin perform private.app_release_seen('{"code":999,"version":"9.9"}'); raise exception 'فشل: عميل أطلق إشعارًا'; exception when insufficient_privilege then null; end;
end $$;
rollback;
select 'كل اختبارات التطبيق نجحت';
