\set ON_ERROR_STOP on
begin;
create temp table t(k text primary key, v text); grant all on t to authenticated, anon;
insert into subscription_plans(name,price,period_days,commission_rate,is_active) values ('مجانية تجريبية',0,30,3,true),('ذهبية',9000,30,4,true),('مخفية',1,30,1,false);
insert into t select name, id::text from subscription_plans where name in ('مجانية تجريبية','ذهبية','مخفية');
insert into subscription_plans(name,price,period_days,is_active,store_id) select 'خاصة',5,30,true,id from stores limit 1;
do $$ declare o jsonb; b text; begin
  o := seller_options(); if not (o->>'commission')::bool or o::text like '%مخفية%' or o::text like '%"خاصة"%' or o::text not like '%ذهبية%' then raise exception 'فشل: الخيارات %',o; end if;
  foreach b in array array['{"commission":false,"plans":false,"rate":5}','{"commission":true,"plans":true,"rate":80}','{"commission":"x","plans":true,"rate":5}','[]'] loop
    begin update app_settings set value=b::jsonb where key='public_merchant_signup'; raise exception 'فشل: قُبل %',b; exception when others then if sqlerrm like 'فشل%' then raise; end if; end; end loop;
  update app_settings set value='{"commission":false,"plans":true,"rate":7}' where key='public_merchant_signup';
end $$;
set local role authenticated; select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-0000000000c1","role":"authenticated"}',true);
do $$ declare s uuid; begin
  begin perform become_seller('متجر أ','shop-a-x','777000111',1); raise exception 'فشل: عمولة وهي مغلقة'; exception when others then if sqlerrm like 'فشل%' then raise; end if; end;
  begin perform become_seller('متجر أ','shop-a-x','777000111',1,null,'plan',(select v::int from t where k='مخفية')); raise exception 'فشل: باقة مخفية'; exception when others then if sqlerrm like 'فشل%' then raise; end if; end;
  insert into t values ('free', become_seller('متجر أ','shop-a-x','777000111',1,null,'plan',(select v::int from t where k='مجانية تجريبية')));
  insert into t values ('paid', become_seller('متجر ب','shop-b-x','777000112',1,null,'plan',(select v::int from t where k='ذهبية')));
  begin update stores set signup_mode='commission', commission_rate=0 where id=(select v::uuid from t where k='paid'); raise exception 'فشل: التاجر غيّر العمولة'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ declare f uuid:=(select v from t where k='free'); p uuid:=(select v from t where k='paid'); begin
  if (select commission_rate from stores where id=p)<>7 or exists(select 1 from store_subscriptions where store_id in (f,p)) then raise exception 'فشل: قبل الاعتماد'; end if;
  update stores set status='active' where id in (f,p);
  if (select count(*) from store_subscriptions where store_id=f)<>1 or (select commission_rate from stores where id=f)<>3 then raise exception 'فشل: المجانية لم تبدأ'; end if;
  if exists(select 1 from store_subscriptions where store_id=p) then raise exception 'فشل: المدفوعة بدأت بلا دفع'; end if;
  update subscription_plans set is_active=false where store_id is null;
  if not (seller_options()->>'commission')::bool then raise exception 'فشل: لا خيار متاح'; end if;
end $$;
-- الأجهزة
set local role authenticated;
do $$ begin perform register_app_device(repeat('a',64)); begin perform register_app_device('short'); raise exception 'فشل'; exception when others then if sqlerrm='فشل' then raise; end if; end;
  begin perform 1 from private.app_devices; raise exception 'فشل: قراءة الأجهزة'; exception when insufficient_privilege then null; end; end $$;
reset role;
update private.app_devices set seen_until=now()-interval '1 minute';
insert into notifications(user_id,title,body,link,kind) values ('00000000-0000-4000-8000-0000000000c1','جديد','نص','/account/orders','order'),('00000000-0000-4000-8000-0000000000c2','لغيري',null,null,'order');
set local role anon; select set_config('request.jwt.claims','{"role":"anon"}',true);
do $$ declare r jsonb; begin
  r:=app_inbox(repeat('a',64)); if not (r->>'known')::bool or r::text not like '%"جديد"%' or r::text like '%لغيري%' then raise exception 'فشل: الصندوق %',r; end if;
  if jsonb_array_length(app_inbox(repeat('a',64))->'items')<>0 then raise exception 'فشل: تكرار'; end if;
  if (app_inbox(repeat('b',64))->>'known')::bool or (app_inbox('x')->>'known')::bool then raise exception 'فشل: رمز مجهول'; end if;
  begin perform register_app_device(repeat('c',64)); raise exception 'فشل: زائر سجّل'; exception when insufficient_privilege then null; end;
  perform unregister_app_device(repeat('a',64)); if (app_inbox(repeat('a',64))->>'known')::bool then raise exception 'فشل: بقي مربوطًا'; end if;
end $$;
rollback;
select 'كل اختبارات تسجيل التاجر وإشعارات التطبيق نجحت';
