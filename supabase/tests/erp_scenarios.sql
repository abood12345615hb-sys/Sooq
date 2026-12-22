\set ON_ERROR_STOP off
\pset tuples_only on
create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u::text, false); end $$;
\set owner '''11111111-1111-4111-8111-111111111111'''
\set staff '''22222222-2222-4222-8222-222222222222'''
\set other '''33333333-3333-4333-8333-333333333333'''
\set s1 '''aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'''

\echo '--- 1) بدون خطة: غير مفعّلة'
select pg_temp.as_user(:staff);
set role authenticated;
select erp_status(:s1)::jsonb->>'writable';
select erp_sync(:s1, '[]'::jsonb);
reset role;
insert into store_subscriptions (store_id, plan_id, starts_at, ends_at) values (:s1, 1, now()-interval '1 day', now()+interval '29 days');

\echo '--- 2) بعد الخطة: حالة'
select pg_temp.as_user(:staff);
set role authenticated;
select erp_status(:s1)::jsonb->>'writable';

\echo '--- 3) دفعة عمليات'
select jsonb_pretty(erp_sync(:s1, $j$[
 {"id":"00000000-0000-4000-8000-000000000001","device_id":"d1","type":"item_upsert","client_ts":"2026-12-05T06:00:00Z","payload":{"id":"10000000-0000-4000-8000-000000000001","name":"سكر","unit":"كغ","price":10,"cost":0,"min_qty":2,"version":1,"linked_offer_id":"ffffffff-ffff-4fff-8fff-ffffffffffff"}},
 {"id":"00000000-0000-4000-8000-000000000002","device_id":"d1","type":"stock_adjust","client_ts":"2026-12-05T06:00:01Z","payload":{"item_id":"10000000-0000-4000-8000-000000000001","delta":10,"reason":"initial"}},
 {"id":"00000000-0000-4000-8000-000000000003","device_id":"d1","type":"sale","client_ts":"2026-12-05T06:01:00Z","payload":{"doc_id":"20000000-0000-4000-8000-000000000001","lines":[{"item_id":"10000000-0000-4000-8000-000000000001","qty":1.5,"price":10}],"discount":1,"total":14,"paid":10,"cogs":0}},
 {"id":"00000000-0000-4000-8000-000000000004","device_id":"d1","type":"sale","client_ts":"2026-12-05T06:02:00Z","payload":{"doc_id":"20000000-0000-4000-8000-000000000002","lines":[{"item_id":"10000000-0000-4000-8000-000000000001","qty":1,"price":10}],"discount":0,"total":999,"paid":10,"cogs":0}},
 {"id":"00000000-0000-4000-8000-000000000005","device_id":"d1","type":"platform_sale","client_ts":"2026-12-05T06:02:00Z","payload":{"doc_id":"20000000-0000-4000-8000-000000000003","total":5}},
 {"id":"00000000-0000-4000-8000-000000000006","device_id":"d1","type":"expense","client_ts":"2026-12-05T06:03:00Z","payload":{"doc_id":"20000000-0000-4000-8000-000000000004","amount":5,"category":"كهرباء"}}
]$j$::jsonb)::jsonb) ;

\echo '--- 4) إعادة إرسال نفسها: duplicate'
select (select string_agg(x->>'status', ',') from jsonb_array_elements(erp_sync(:s1, $j$[{"id":"00000000-0000-4000-8000-000000000003","device_id":"d1","type":"sale","client_ts":"2026-12-05T06:01:00Z","payload":{}}]$j$::jsonb)->'results') x);
select count(*) as docs_after_resend from erp_docs;

\echo '--- 5) تحويل: خروج 4 للمنصة (المنصة 5 -> 9)'
select (select string_agg(x->>'status'||coalesce(':'||(x->>'reason'),''), ',') from jsonb_array_elements(erp_sync(:s1, $j$[{"id":"00000000-0000-4000-8000-000000000011","device_id":"d1","type":"transfer_out","client_ts":"2026-12-05T06:10:00Z","payload":{"item_id":"10000000-0000-4000-8000-000000000001","qty":4}}]$j$::jsonb)->'results') x);
\echo '--- 6) إرجاع 20 مرفوض، ثم 3 مقبول (9 -> 6)'
select (select string_agg(x->>'status'||coalesce(':'||(x->>'reason'),''), ',') from jsonb_array_elements(erp_sync(:s1, $j$[{"id":"00000000-0000-4000-8000-000000000012","device_id":"d1","type":"transfer_in","client_ts":"2026-12-05T06:11:00Z","payload":{"item_id":"10000000-0000-4000-8000-000000000001","qty":20}},{"id":"00000000-0000-4000-8000-000000000013","device_id":"d1","type":"transfer_in","client_ts":"2026-12-05T06:12:00Z","payload":{"item_id":"10000000-0000-4000-8000-000000000001","qty":3}}]$j$::jsonb)->'results') x);
reset role;
select 'platform on_hand = ' || qty_on_hand from inventory_levels where offer_id='ffffffff-ffff-4fff-8fff-ffffffffffff';
select 'ops=' || count(*) from erp_ops;
select 'moves=' || count(*) from erp_stock_moves;

\echo '--- 7) متجر آخر لا يصل'
select pg_temp.as_user(:other);
set role authenticated;
select erp_sync(:s1, '[]'::jsonb);
select erp_pull(:s1, 0, 10);
select 'rows visible to other: ' || count(*) from erp_ops;

\echo '--- 8) pull للموظف'
reset role; select pg_temp.as_user(:staff); set role authenticated;
select jsonb_array_length(erp_pull(:s1, 0, 500)->'ops') || ' ops, more=' || (erp_pull(:s1, 0, 3)->>'more');
\echo '--- 9) تعديل مباشر مرفوض'
update erp_ops set skew = true;
insert into erp_ops (id, store_id, device_id, type, payload, client_ts) values (gen_random_uuid(), :s1, 'x', 'expense', '{}', now());
reset role;
update erp_docs set total = 1;

\echo '--- 10) الإدارة: إيقاف عام يمنع الكتابة لكن القراءة تبقى'
update app_settings set value='false'::jsonb where key='erp_enabled';
select pg_temp.as_user(:staff); set role authenticated;
select erp_status(:s1)::jsonb->>'writable' || '/' || (erp_status(:s1)::jsonb->>'readable');
select erp_sync(:s1, '[]'::jsonb);
select jsonb_array_length(erp_pull(:s1, 0, 500)->'ops');
reset role; update app_settings set value='true'::jsonb where key='erp_enabled';

\echo '--- 11) ربط مبيعات المنصة'
select pg_temp.as_user(:owner); set role authenticated;
select erp_set_link(:s1, true);
reset role;
insert into orders (id, user_id, address_snapshot, grand_total, subtotal, idempotency_key) values ('99999999-9999-4999-8999-999999999999', :other, '{}', 100, 100, gen_random_uuid());
insert into sub_orders (id, order_id, store_id, sub_no, subtotal, total, commission_rate, commission_amount, merchant_net) values ('88888888-8888-4888-8888-888888888888','99999999-9999-4999-8999-999999999999', :s1, 'SO-1', 100, 100, 5, 5, 95);
update sub_orders set status='delivered' where id='88888888-8888-4888-8888-888888888888';
update sub_orders set status='delivered' where id='88888888-8888-4888-8888-888888888888';
select kind||' '||total from erp_docs where kind='platform_sale' and id='88888888-8888-4888-8888-888888888888';
select 'platform ops=' || count(*) from erp_ops where type='platform_sale' and device_id='platform';

\echo '--- 12) انتهاء الخطة: مهلة 7 أيام ثم رفض'
update store_subscriptions set ends_at = now() - interval '3 days';
select pg_temp.as_user(:staff); set role authenticated; select erp_status(:s1)::jsonb->>'writable';
reset role; update store_subscriptions set ends_at = now() - interval '9 days';
set role authenticated; select erp_status(:s1)::jsonb->>'writable' || '/' || (erp_status(:s1)::jsonb->>'readable');
