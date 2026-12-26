-- على نسخة محلية فقط
\set ON_ERROR_STOP on
create or replace function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claims', jsonb_build_object('sub', '00000000-0000-4000-8000-0000000000'||u, 'role','authenticated')::text, false) $$;
create or replace function pg_temp.no(q text, m text) returns void language plpgsql as $$ begin begin execute q; exception when others then if sqlerrm like '%'||m||'%' then return; end if; raise exception 'فشل: رسالة غير متوقعة [%] بدل [%]', sqlerrm, m; end; raise exception 'فشل: قُبل ما يجب رفضه (%)', m; end $$;
create or replace function pg_temp.offer(p text, s text) returns uuid language sql security definer as $$ select so.id from public.seller_offers so join public.product_variants v on v.id=so.variant_id join public.products p2 on p2.id=v.product_id join public.stores st on st.id=so.store_id where p2.slug=p and st.slug=s limit 1 $$;
begin;
update app_settings set value='false' where key='admin_mfa_required'; update app_settings set value='1000000' where key='cod_max_amount';
update stores set commission_rate=10; update seller_offers set price=8000 where id=pg_temp.offer('smart-watch-fit','tech-plus');
delete from merchant_discounts; insert into merchant_discounts(store_id,offer_id,type,value,starts_at,is_active) select store_id,id,'percent',25,now()-interval '1 hour',true from seller_offers where id=pg_temp.offer('smart-watch-fit','tech-plus');
do $$ declare o uuid; s record; ret uuid; b text; exp numeric; begin
  foreach b in array array['discounted','original'] loop
    update app_settings set value=to_jsonb(b) where key='commission_base';
    perform pg_temp.as_user('c1'); perform cart_add(pg_temp.offer('smart-watch-fit','tech-plus'),2);
    o:=(place_order((select id from addresses where user_id=auth.uid()),null,null,gen_random_uuid(),'cod','delivery'))->>'order_id';
    select * into s from sub_orders where order_id=o; exp := case b when 'original' then 1600 else 1200 end;
    if s.subtotal<>12000 or s.commission_amount<>exp or s.merchant_net<>12000-exp or s.commission_base<>b then raise exception 'فشل: % % % %',b,s.subtotal,s.commission_amount,s.merchant_net; end if;
    insert into returns(order_item_id,sub_order_id,user_id,qty,reason,status) select id,s.id,auth.uid(),1,'اختبار','refunded' from order_items where sub_order_id=s.id returning id into ret;
    if private.return_net(ret)<>s.merchant_net/2 then raise exception 'فشل: مرتجع % %',b,private.return_net(ret); end if;
  end loop;
end $$;
-- المحافظ
select pg_temp.no($q$update app_settings set value='[{"key":"cod","label":"نقد","enabled":true},{"key":"w_x","label":"نقد","enabled":true}]' where key='public_payment_methods'$q$,'بالاسم نفسه');
select pg_temp.no($q$update app_settings set value='[{"key":"Bad-1","label":"محفظة","enabled":true}]' where key='public_payment_methods'$q$,'اسمًا');
select pg_temp.no($q$update app_settings set value=(select jsonb_agg(x) from jsonb_array_elements(value) x where x->>'key'<>'cod') where key='public_payment_methods'$q$,'مستخدمة في طلبات');
update app_settings set value=value||'[{"key":"w_abcdef","label":"بيس","account":"777","enabled":true}]' where key='public_payment_methods';
do $$ begin if not private.payment_method_ok('w_abcdef') then raise exception 'فشل: محفظة جديدة'; end if; end $$;
update app_settings set value=(select jsonb_agg(case when x->>'key'='w_abcdef' then x||'{"enabled":false,"deleted":true}' else x end) from jsonb_array_elements(value) x) where key='public_payment_methods';
do $$ begin if private.payment_method_ok('w_abcdef') then raise exception 'فشل: محذوفة ومقبولة'; end if; end $$;
-- الدردشة
select pg_temp.as_user('c1'); set local role authenticated;
do $$ declare c uuid; j jsonb; begin
  c:=chat_open(pg_temp.offer('smart-watch-fit','tech-plus')); if c<>chat_open(pg_temp.offer('smart-watch-fit','tech-plus')) then raise exception 'فشل: محادثة مكررة'; end if;
  perform set_config('t.c',c::text,false); if jsonb_array_length(chat_list())<>0 then raise exception 'فشل: محادثة فارغة ظاهرة'; end if;
  perform chat_send(c,'هل متوفر أسود؟'); perform chat_send(c,'وكم الضمان؟');
  j:=chat_messages_get(c)||jsonb_build_object('l',chat_list()); if j::text like '%تقنية بلس%' or j::text like '%tech-plus%' or j::text like '%store_id%' then raise exception 'فشل: اسم المتجر ظهر للعميل %',j; end if;
  perform pg_temp.no('select * from chats','permission denied'); perform pg_temp.no('select * from chat_messages','permission denied');
end $$;
select pg_temp.as_user('c2');
do $$ begin perform pg_temp.no(format('select chat_messages_get(%L)',current_setting('t.c')),'غير موجودة'); perform pg_temp.no(format('select chat_send(%L,''x'')',current_setting('t.c')),'غير موجودة'); perform pg_temp.no('select chat_list(null,true)','صلاحية'); end $$;
select pg_temp.as_user('a2');
do $$ begin perform pg_temp.no(format('select chat_messages_get(%L)',current_setting('t.c')),'غير موجودة'); perform pg_temp.no(format('select chat_list(%L)',(select id from stores where slug='tech-plus')),'صلاحية'); end $$;
select pg_temp.as_user('f1');
do $$ begin perform pg_temp.no(format('select chat_messages_get(%L)',current_setting('t.c')),'غير موجودة'); end $$;
select pg_temp.as_user('a1');
do $$ declare j jsonb; begin
  j:=chat_list((select id from stores where slug='tech-plus')); if (j->0->>'unread')::int<>2 or j->0->>'with'<>'زبون' then raise exception 'فشل: قائمة التاجر %',j; end if;
  perform chat_messages_get(current_setting('t.c')::uuid); perform chat_send(current_setting('t.c')::uuid,'نعم متوفر');
  perform pg_temp.no(format('select chat_open(%L)',pg_temp.offer('smart-watch-fit','tech-plus')),'من متجرك');
  perform chat_flag(current_setting('t.c')::uuid,'block');
end $$;
select pg_temp.as_user('c1');
do $$ begin perform pg_temp.no(format('select chat_send(%L,''x'')',current_setting('t.c')),'أُوقفت'); perform pg_temp.no(format('select chat_flag(%L,''unblock'')',current_setting('t.c')),'غير مسموح'); perform chat_flag(current_setting('t.c')::uuid,'report'); end $$;
select pg_temp.as_user('f1');
do $$ begin if chat_messages_get(current_setting('t.c')::uuid)->>'role'<>'staff' then raise exception 'فشل: مراجعة البلاغ'; end if; perform pg_temp.no(format('select chat_send(%L,''x'')',current_setting('t.c')),'غير موجودة'); end $$;
reset role;
do $$ begin if (select count(*) from notifications where kind='chat' and user_id='00000000-0000-4000-8000-0000000000a1')<>1 then raise exception 'فشل: إشعارات مكررة'; end if; end $$;
rollback;
\echo 'كل اختبارات العمولة والمحافظ والدردشة نجحت'
