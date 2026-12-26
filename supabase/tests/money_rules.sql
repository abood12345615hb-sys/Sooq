-- يُشغَّل على نسخة محلية فقط: psql -f. يطبع «فشل» عند أي خلل.
\set ON_ERROR_STOP on
create or replace function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claims', jsonb_build_object('sub', '00000000-0000-4000-8000-0000000000'||u, 'role','authenticated')::text, false) $$;
begin;
update app_settings set value='false' where key='admin_mfa_required';
update app_settings set value='1000000' where key='cod_max_amount';
update stores set commission_rate=10;
insert into coupons(code,issuer,type,value,min_cart_value,per_user_limit) values('PLAT1000','platform','fixed',1000,0,5);
do $$
declare o uuid; r jsonb; s record; ret uuid; a text; n int; x numeric;
begin
  perform pg_temp.as_user('c1');
  insert into points_transactions(user_id,amount,kind,status,note) values(auth.uid(),500,'signup','available','اختبار');
  perform cart_add((select so.id from seller_offers so join product_variants v on v.id=so.variant_id join products p on p.id=v.product_id where p.slug='smart-watch-fit' and so.store_id=(select id from stores where slug='tech-plus')),2);
  perform cart_add((select so.id from seller_offers so join product_variants v on v.id=so.variant_id join products p on p.id=v.product_id where p.slug='cotton-tshirt' limit 1),1);
  r:=place_order((select id from addresses where user_id=auth.uid()),'PLAT1000',null,gen_random_uuid(),'cod','delivery',null,200); o:=(r->>'order_id')::uuid;
  select * into s from sub_orders where order_id=o and store_id=(select id from stores where slug='tech-plus');
  if s.merchant_net<>s.subtotal*0.9 or s.commission_amount<>s.subtotal*0.1 then raise exception 'فشل: كوبون المنصة أثر على التاجر % % %',s.subtotal,s.commission_amount,s.merchant_net; end if;
  update sub_orders set status='delivered', delivered_at=now()-interval '10 days' where order_id=o; update orders set status='delivered' where id=o;
  r:=order_review_info(o);
  r:=submit_order_reviews(o,(select jsonb_agg(jsonb_build_object('item',e->>'id','rating',5,'comment','جيد')) from jsonb_array_elements(r->'items') e),'{"rating":5}');
  if (r->>'pending')::int<>0 or (r->>'delivery_points')::int<>0 then raise exception 'فشل: بعد المهلة %',r; end if;
  -- كل متجر دفع نقاط منتجه فقط
  for a,x in select st.slug, sum(c.amount) from store_charges c join stores st on st.id=c.store_id where kind='review_points' group by 1 loop
    if x<>(select floor(sum(i.unit_price*i.qty)/100) from order_items i join sub_orders so on so.id=i.sub_order_id join stores t on t.id=so.store_id where so.order_id=o and t.slug=a) then raise exception 'فشل: تكلفة %=%',a,x; end if;
    raise notice 'تكلفة % = %',a,x;
  end loop;
  insert into returns(order_item_id,sub_order_id,user_id,qty,reason,status) select id,s.id,auth.uid(),1,'اختبار','refunded' from order_items where sub_order_id=s.id returning id into ret;
  if private.return_net(ret)<>s.merchant_net/2 then raise exception 'فشل: المرتجع % من %',private.return_net(ret),s.merchant_net; end if;
  if exists(select 1 from (select entry_id from journal_lines group by 1 having sum(debit)<>sum(credit)) q) then raise exception 'فشل: قيد غير متوازن'; end if;
  update review_rewards set available_at=now()-interval '1 day';
  perform pg_temp.as_user('a1');
  r:=merchant_statement((select id from stores where slug='tech-plus'),current_date-30,current_date+1);
  if not exists(select 1 from jsonb_array_elements(r->'rows') c where c->'review'->>'slug'='smart-watch-fit') then raise exception 'فشل: كشف التاجر بلا رابط المنتج %',r->'rows'; end if;
  raise notice 'الكشف: %', left(r::text,900);
  perform pg_temp.as_user('d1');
  update settlements set status=status where false;
  r:=to_jsonb(admin_generate_settlement((select id from stores where slug='tech-plus')));
  raise notice 'التسوية: %', (select to_jsonb(q) from settlements q order by created_at desc limit 1);
end $$;
-- الصلاحيات المباشرة
select pg_temp.as_user('a2'); set local role authenticated;
do $$ begin
  if exists(select 1 from review_rewards w join stores s on s.id=w.store_id where s.slug<>'dar-alanaqa') then raise exception 'فشل: تاجر يرى مكافآت متجر آخر'; end if;
  if not exists(select 1 from review_rewards) then raise exception 'فشل: التاجر لا يرى مكافآته'; end if;
  begin insert into review_rewards(review_id) values(gen_random_uuid()); raise exception 'فشل: كتابة'; exception when insufficient_privilege then null; end;
  begin update review_rewards set points=0; raise exception 'فشل: تعديل'; exception when insufficient_privilege then null; end;
  begin perform order_review_info((select id from orders limit 1)); perform submit_order_reviews(gen_random_uuid(),'[]'); raise exception 'فشل: طلب غيره'; exception when sqlstate 'P0002' then null; end;
end $$;
reset role; select pg_temp.as_user('c2'); set local role authenticated;
do $$ begin
  if exists(select 1 from review_rewards) or exists(select 1 from delivery_reviews) then raise exception 'فشل: عميل يرى مكافآت غيره'; end if;
  begin perform private.release_review_rewards(); raise exception 'فشل: دالة داخلية'; exception when insufficient_privilege then null; end;
end $$;
reset role; set local role anon;
do $$ begin
  begin perform 1 from review_rewards; raise exception 'فشل: زائر'; exception when insufficient_privilege then null; end;
  begin perform submit_order_reviews(gen_random_uuid(),'[]'); raise exception 'فشل: زائر دالة'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
\echo 'كل اختبارات المال نجحت'
