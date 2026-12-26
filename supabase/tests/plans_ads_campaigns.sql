-- على نسخة محلية فقط
\set ON_ERROR_STOP on
create or replace function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claims', jsonb_build_object('sub', '00000000-0000-4000-8000-0000000000'||u, 'role','authenticated')::text, false) $$;
create or replace function pg_temp.no(q text, m text) returns void language plpgsql as $$ begin begin execute q; exception when others then if sqlerrm like '%'||m||'%' then return; end if; raise exception 'فشل: رسالة غير متوقعة [%] بدل [%]', sqlerrm, m; end; raise exception 'فشل: قُبل ما يجب رفضه (%)', m; end $$;
create or replace function pg_temp.st(s text) returns uuid language sql security definer as $$ select id from public.stores where slug=s $$;
create or replace function pg_temp.pr(s text) returns uuid language sql security definer as $$ select id from public.products where slug=s $$;
begin;
update app_settings set value='false' where key='admin_mfa_required'; update app_settings set value='3000' where key='story_monthly_price';
insert into user_roles(user_id,role) values('00000000-0000-4000-8000-0000000000c2','content');
insert into subscription_plans(name,price,period_days,ads_included,story_included) values('أساسية',5000,30,2,false);
update ad_packages set is_active=true;
insert into storage.objects(bucket_id,name) values('payment-proofs',pg_temp.st('tech-plus')||'/a.jpg');
-- زائر
set local role anon;
do $$ begin perform count(*) from subscription_plans; perform count(*) from content_blocks; perform get_sponsored_banners(); perform pg_temp.no('select * from store_requests','permission denied'); perform pg_temp.no('select * from campaign_links','permission denied'); perform pg_temp.no('select merchant_subscription(gen_random_uuid())','permission denied'); end $$;
reset role; select pg_temp.as_user('a1'); set local role authenticated;
do $$ declare s uuid:=pg_temp.st('tech-plus'); p int:=(select id from subscription_plans where name='أساسية'); r uuid; ad uuid; begin
  perform merchant_subscription(s);
  perform pg_temp.no(format('select merchant_subscription(%L)',pg_temp.st('dar-alanaqa')),'لا تملك');
  perform pg_temp.no(format('select merchant_submit_payment(%L,''plan'',%s,null,''kash'',''REF1'',null,1)',s,p),'تغيّر السعر');
  perform pg_temp.no(format('select merchant_submit_payment(%L,''plan'',%s,null,''cod'',''REF1'',null,5000)',s,p),'طريقة التحويل');
  perform pg_temp.no(format('select merchant_submit_payment(%L,''plan'',%s,null,''kash'',''REF1'',%L,5000)',s,p,pg_temp.st('dar-alanaqa')||'/x.jpg'),'غير صالحة');
  r:=merchant_submit_payment(s,'plan',p,null,'kash','REF1',s||'/a.jpg',5000); perform set_config('t.r',r::text,false);
  perform pg_temp.no(format('select merchant_submit_payment(%L,''plan'',%s,null,''kash'',''REF2'',null,5000)',s,p),'بانتظار المراجعة');
  perform pg_temp.no(format('select merchant_submit_payment(%L,''story'',null,null,''kash'',''ref1'',null,3000)',s),'مستخدم من قبل');
  perform pg_temp.no(format('select admin_review_request(%L,true)',r),'صلاحية');
  perform pg_temp.no('update store_requests set status=''approved''','permission denied');
  if exists(select 1 from store_subscriptions) then raise exception 'فشل: تفعيل قبل الاعتماد'; end if;
  -- إعلان
  perform pg_temp.no(format('select merchant_create_ad(%L,(select id from ad_packages where name like ''ظهور في الواجهة — أسبوع''),%L,null,null)',s,pg_temp.pr('oud-perfume')),'غير متاح في متجرك');
  perform pg_temp.no(format('select merchant_create_ad(%L,(select id from ad_packages where name like ''بنر منتجك%%''),%L,''خصم 90%%'',null)',s,pg_temp.pr('smart-watch-fit')),'لا تكتب سعرًا');
  ad:=merchant_create_ad(s,(select id from ad_packages where name like 'بنر منتجك%'),pg_temp.pr('smart-watch-fit'),'ساعة تتابع يومك','توصيل لكل المحافظات'); perform set_config('t.ad',ad::text,false);
  if get_sponsored_banners()::text like '%'||ad||'%' then raise exception 'فشل: إعلان قبل الدفع'; end if;
  perform set_config('t.ra',merchant_submit_payment(s,'ad',null,ad,'kash','REF3',null,10000)::text,false);
  perform pg_temp.no(format('select merchant_cancel_ad(%L)',ad),'بعد إرسال الدفع');
  if get_sponsored_banners()::text like '%'||ad||'%' then raise exception 'فشل: إعلان قبل الموافقة'; end if;
end $$;
select pg_temp.as_user('f1');
do $$ begin
  perform admin_review_request(current_setting('t.r')::uuid,true); perform pg_temp.no(format('select admin_review_request(%L,true)',current_setting('t.r')),'من قبل');
  perform pg_temp.no(format('select admin_review_request(%L,false)',current_setting('t.ra')),'سبب');
  perform admin_review_request(current_setting('t.ra')::uuid,true);
  if get_sponsored_banners()::text not like '%'||current_setting('t.ad')||'%' then raise exception 'فشل: الإعلان المعتمد لا يظهر'; end if;
  perform admin_custom_plan(pg_temp.st('dar-alanaqa'),7000,60,5,0,false,'عقد 12',false,false);
end $$;
reset role;
do $$ declare s uuid:=pg_temp.st('tech-plus'); n int; begin
  if (select count(*) from store_subscriptions where store_id=s)<>1 or (select status from store_charges where store_id=s and kind='subscription')<>'paid' then raise exception 'فشل: الباقة'; end if;
  perform private.end_ads(); perform private.end_ads(); select count(*) into n from ad_campaigns where subscription_id is not null; if n<>1 then raise exception 'فشل: تدوير %',n; end if;
  update ad_campaigns set ends_at=now()-interval '1 second' where subscription_id is not null; perform private.end_ads(); 
  if (select count(distinct product_id) from ad_campaigns where subscription_id is not null)<>2 then raise exception 'فشل: التدوير لا يغيّر المنتج'; end if;
  update ad_campaigns set ends_at=now()-interval '1 second' where status='active'; perform private.end_ads(); if (select count(*) from ad_campaigns where subscription_id is not null)<>2 then raise exception 'فشل: تجاوز العدد المضمن'; end if;
  if exists(select 1 from (select entry_id from journal_lines group by 1 having sum(debit)<>sum(credit)) q) then raise exception 'فشل: قيد'; end if;
end $$;
select pg_temp.as_user('a1'); set local role authenticated;
do $$ begin if merchant_subscription(pg_temp.st('tech-plus'))::text like '%عقد 12%' or exists(select 1 from subscription_plans where contract_note='عقد 12') then raise exception 'فشل: اتفاق متجر ظهر لمتجر آخر'; end if; end $$;
-- الاستوري من منتج
do $$ declare s uuid:=pg_temp.st('tech-plus'); i uuid; begin
  perform pg_temp.no(format('select merchant_publish_story(%L,null,null,''image'',null,null,%L,''product'',''top'',24)',s,pg_temp.pr('oud-perfume')),'ليس من متجرك');
  perform pg_temp.no(format('select merchant_publish_story(%L,''https://images.unsplash.com/evil'',null,''image'',null,null,%L,''product'',''top'',24)',s,pg_temp.pr('smart-watch-fit')),'لا توجد صورة');
  i:=merchant_publish_story(s,null,null,'image','جديدنا','ساعة',pg_temp.pr('smart-watch-fit'),'cart','top',24);
  if get_story_feed()::text not like '%"cta": "cart"%' or get_story_feed()::text not like '%offer_id%' then raise exception 'فشل: زر السلة'; end if;
end $$;
reset role; update store_story_plans set cancelled_at=now();
select pg_temp.as_user('a1'); set local role authenticated;
do $$ begin perform pg_temp.no(format('select merchant_publish_story(%L,null,null,''image'',null,null,%L,''auto'',''top'',24)',pg_temp.st('tech-plus'),pg_temp.pr('smart-watch-fit')),'غير ساري'); if jsonb_array_length(get_story_feed())<>0 then raise exception 'فشل: حالات بعد انتهاء الاشتراك'; end if; end $$;
reset role; update store_story_plans set cancelled_at=null; update app_settings set value='90' where key='story_interest_weight';
insert into activity_events(user_id,event,product_id) select '00000000-0000-4000-8000-0000000000c1','cart',pg_temp.pr('oud-perfume'); 
select pg_temp.as_user('c1'); set local role authenticated;
do $$ begin if get_story_feed()->0->'store'->>'slug'<>'perfume-house' then raise exception 'فشل: الاهتمام لا يقدّم المتجر %',get_story_feed()->0->'store'; end if; if get_story_feed()::text like '%affinity%' then raise exception 'فشل: كشف الاهتمام'; end if; perform set_privacy(false,null); perform pg_temp.no('select * from private.my_interests()','permission denied'); end $$;
-- دور المحتوى
select pg_temp.as_user('c2');
do $$ declare j jsonb; begin
  insert into content_blocks(kind,title,link) values('banner','حملة','/gifts'); insert into campaign_links(code,title,target,created_by) values('eid-1','عيد','/p/smart-watch-fit',auth.uid());
  perform pg_temp.no('insert into campaign_links(code,title,target,created_by) values(''bad-1'',''سيئ'',''//evil.com'',auth.uid())','target');
  perform pg_temp.no('insert into campaign_links(code,title,target,created_by) values(''bad-2'',''سيئ'',''/admin'',auth.uid())','target');
  perform pg_temp.no('update campaign_links set clicks=9','permission denied');
  if exists(select 1 from orders) or exists(select 1 from journal_lines) or exists(select 1 from store_requests) or exists(select 1 from addresses where user_id<>auth.uid()) or (select count(*) from profiles)>1 then raise exception 'فشل: دور المحتوى يرى بيانات لا تخصه'; end if;
  perform pg_temp.no('select admin_finance_overview()','صلاحية'); perform pg_temp.no('select admin_global_orders()','صلاحية'); perform pg_temp.no('select admin_adjust_points(auth.uid(),100,''x'')','صلاحي');
  perform pg_temp.no('select admin_broadcast(''user'',''سلام'',null,null,auth.uid())','لمدير المنصة'); perform pg_temp.no('select admin_broadcast(''all'',''سلام'',null,null,null,null,null,true)','لمدير المنصة');
  j:=admin_broadcast('all','عرض اليوم'); if (j->>'recipients')::int<4 then raise exception 'فشل: إرسال %',j; end if;
end $$;
select pg_temp.as_user('c1'); do $$ begin perform set_privacy(null,false); end $$;
select pg_temp.as_user('d1');
do $$ declare j jsonb; begin j:=admin_broadcast('all','عرض ثان'); if (j->>'recipients')::int<>0 then raise exception 'فشل: تجاوز الحد اليومي %',j; end if; end $$;
reset role; update notifications set created_at=now()-interval '2 days' where kind='broadcast'; update broadcasts set created_at=now()-interval '1 hour';
select pg_temp.as_user('d1'); set local role authenticated;
do $$ declare j jsonb; begin j:=admin_broadcast('all','عرض ثالث'); if (j->>'skipped')::int<>1 then raise exception 'فشل: من أوقف العروض %',j; end if; if admin_broadcast_count('interest',null,null,'beauty')<>0 then raise exception 'فشل: شريحة الاهتمام تجاهلت الخصوصية'; end if; end $$;
-- الروابط
reset role; set local role anon;
do $$ begin if campaign_open('eid-1')->>'target'<>'/p/smart-watch-fit' or campaign_open('zzz')->>'state'<>'missing' then raise exception 'فشل: الرابط'; end if; perform campaign_click('eid-1'); perform campaign_click('eid-1'); end $$;
reset role; do $$ begin if (select clicks from campaign_links where code='eid-1')<>1 then raise exception 'فشل: عد الضغطات'; end if; update products set status='archived' where slug='smart-watch-fit'; if campaign_open('eid-1')->>'state'<>'ended' then raise exception 'فشل: منتج غير متاح'; end if; end $$;
rollback;
\echo 'كل اختبارات الاشتراكات والإعلانات والحملات نجحت'
