-- 0034: إشعار العميل لا يشير إلى تعدد الشحنات أو المتاجر
do $$
declare d text := pg_get_functiondef('private.apply_sub_status(public.sub_orders,public.sub_order_status,text)'::regprocedure);
begin
  if position('إحدى شحنات طلبك: ' in d) = 0 then raise exception 'النص غير موجود'; end if;
  execute replace(d, 'إحدى شحنات طلبك: ', 'جزء من طلبك: ');
end $$;
