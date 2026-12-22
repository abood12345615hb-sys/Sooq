-- 0035: انقطاع الشبكة (بلا رد من الموقع) تُعاد محاولته بعد دقيقة، وأخطاء الموقع بعد 10 دقائق
do $$
declare d text := pg_get_functiondef('private.image_index_tick()'::regprocedure);
  a text := 'set request_id = null, next_try = now() + interval ''10 minutes'',';
begin
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'النص غير موجود'; end if;
  execute replace(d, a, 'set request_id = null, next_try = now() + case when r.status_code is null then interval ''1 minute'' else interval ''10 minutes'' end,');
end $$;
