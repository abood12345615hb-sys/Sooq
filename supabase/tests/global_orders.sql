-- على نسخة محلية فقط
\set ON_ERROR_STOP on
create or replace function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claims', jsonb_build_object('sub', '00000000-0000-4000-8000-0000000000'||u, 'role','authenticated')::text, false) $$;
create or replace function pg_temp.no(q text, m text) returns void language plpgsql as $$ begin begin execute q; exception when others then if sqlerrm like '%'||m||'%' then return; end if; raise exception 'فشل: رسالة غير متوقعة [%] بدل [%]', sqlerrm, m; end; raise exception 'فشل: قُبل ما يجب رفضه (%)', m; end $$;
begin;
update app_settings set value='false' where key='admin_mfa_required';
select pg_temp.as_user('c1'); set local role authenticated;
do $$ declare a uuid := (select id from addresses limit 1); o uuid; k uuid := gen_random_uuid(); t numeric; begin
  perform pg_temp.no(format('select global_submit(1, ''[{"url":"https://evil.com/shein.com"}]'', %L, null, gen_random_uuid())', a), 'الرابط لا يتبع');
  perform pg_temp.no(format('select global_submit(1, ''[{"url":"https://shein.com.evil.com/x"}]'', %L, null, gen_random_uuid())', a), 'الرابط لا يتبع');
  perform pg_temp.no(format('select global_submit(1, ''[{"url":"https://evilshein.com/x"}]'', %L, null, gen_random_uuid())', a), 'الرابط لا يتبع');
  perform pg_temp.no(format('select global_submit(1, ''[{"url":"https://shein.com@evil.com/x"}]'', %L, null, gen_random_uuid())', a), 'الرابط لا يتبع');
  perform pg_temp.no(format('select global_submit(1, ''[{"url":"http://shein.com/x"}]'', %L, null, gen_random_uuid())', a), 'الرابط لا يتبع');
  perform pg_temp.no(format('select global_submit(1, ''[{"url":"javascript:alert(1)//https://shein.com/"}]'', %L, null, gen_random_uuid())', a), 'الرابط لا يتبع');
  o := global_submit(1, '[{"url":"https://ar.shein.com/dress-1.html?x=1","qty":2,"details":"M أحمر","price":1}]', a, 'هدية', k);
  if o <> global_submit(1, '[{"url":"https://ar.shein.com/dress-1.html"}]', a, null, k) then raise exception 'فشل: تكرر الإرسال'; end if;
  perform set_config('t.o', o::text, false);
  perform pg_temp.no(format('select global_accept(%L, 1, ''kash'')', o), 'لا يوجد سعر');
  perform pg_temp.no(format('select admin_global_quote(%L, ''USD'', 10, 535, 0,0,0, 10, 20, null)', o), 'صلاحية');
  perform pg_temp.no('select 1 from global_orders', 'permission denied');
end $$;
select pg_temp.as_user('c2');
do $$ declare o uuid := current_setting('t.o')::uuid; begin
  if jsonb_array_length(global_my_orders(o)) <> 0 then raise exception 'فشل: عميل يرى طلب غيره'; end if;
  perform pg_temp.no(format('select global_cancel(%L)', o), 'غير موجود');
  perform pg_temp.no('select admin_global_orders()', 'صلاحية');
end $$;
select pg_temp.as_user('f1');
do $$ declare o uuid := current_setting('t.o')::uuid; t numeric; begin
  t := admin_global_quote(o, 'usd', 20, 535.5, 3000, 1000, 0, 14, 25, 'شامل الجمارك'); if t <> 14710 then raise exception 'فشل: المجموع %', t; end if;
  perform pg_temp.no(format('select admin_global_payment(%L, ''R1'', 14710)', o), 'لا ينتظر');
end $$;
select pg_temp.as_user('c1');
do $$ declare o uuid := current_setting('t.o')::uuid; j jsonb; begin
  j := global_my_orders(o)->0; if j ? 'purchase_cost' or j ? 'quoted_by' then raise exception 'فشل: بيانات داخلية ظاهرة للعميل'; end if;
  perform pg_temp.no(format('select global_accept(%L, 100, ''kash'')', o), 'تغيّر السعر');
  perform pg_temp.no(format('select global_accept(%L, 14710, ''cod'')', o), 'تُدفع مقدمًا');
  perform global_accept(o, 14710, (select m->>'key' from app_settings, jsonb_array_elements(value) m where key='public_payment_methods' and m->>'key'<>'cod' and (m->>'enabled')::boolean limit 1));
end $$;
select pg_temp.as_user('f1');
do $$ declare o uuid := current_setting('t.o')::uuid; begin
  perform pg_temp.no(format('select admin_global_quote(%L, ''USD'', 1, 1, 0,0,0, 1, 2, null)', o), 'بعد موافقة العميل');
  perform pg_temp.no(format('select admin_global_payment(%L, ''R1'', 1)', o), 'لا يطابق');
  perform admin_global_payment(o, 'R1', 14710);
  perform pg_temp.no(format('select admin_global_status(%L, ''shipped'')', o), 'غير مسموح');
  perform admin_global_status(o, 'purchased', null, 11000); perform admin_global_status(o, 'shipped', null, null, 'TRK1');
end $$;
select pg_temp.as_user('c1');
do $$ begin perform pg_temp.no(format('select global_cancel(%L)', current_setting('t.o')), 'بعد شراء'); end $$;
select pg_temp.as_user('f1');
do $$ declare o uuid := current_setting('t.o')::uuid; begin perform admin_global_status(o, 'arrived'); perform admin_global_status(o, 'delivered'); end $$;
reset role;
do $$ declare b jsonb; begin
  if exists(select 1 from (select entry_id from journal_lines group by 1 having sum(debit)<>sum(credit)) q) then raise exception 'فشل: قيد غير متوازن'; end if;
  select jsonb_object_agg(account, d) into b from (select account, sum(debit-credit) d from journal_lines l join journal_entries e on e.id=l.entry_id where e.ref_type like 'global%' group by 1) x;
  if b <> '{"cash":3710.00,"global_cost":11000.00,"global_revenue":-14710.00,"customer_deposits":0.00}'::jsonb then raise exception 'فشل: الأرصدة %', b; end if;
end $$;
set local role anon; select jsonb_object_keys(benefits_center()) limit 1;
do $$ begin perform pg_temp.no('select global_my_orders()', 'permission denied'); perform pg_temp.no('select code from coupons', 'permission denied'); end $$;
rollback;
\echo 'كل اختبارات الطلبات العالمية نجحت'
