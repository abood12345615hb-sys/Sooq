create or replace function private._patch_fn(p_fn regprocedure, p_old text, p_new text)
returns void language plpgsql as $$
declare
  v_def text := pg_get_functiondef(p_fn);
  v_pat text := regexp_replace(regexp_replace(p_old, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
  v_n   int  := (select count(*) from regexp_matches(v_def, v_pat, 'g'));
begin
  if v_n <> 1 then
    raise exception '_patch_fn: النص المطلوب ظهر % مرة في % (المتوقع 1): %', v_n, p_fn, left(p_old, 80);
  end if;
  execute regexp_replace(v_def, v_pat, replace(p_new, '\', '\\'));
end $$;

alter table public.delivery_codes       add column if not exists created_at timestamptz not null default now(), add column if not exists expires_at timestamptz, add column if not exists used_at timestamptz;
alter table public.order_delivery_codes add column if not exists created_at timestamptz not null default now(), add column if not exists expires_at timestamptz, add column if not exists used_at timestamptz;
insert into public.app_settings (key, value) values ('delivery_otp_ttl_hours', '72'::jsonb) on conflict (key) do nothing;

create or replace function private.set_otp_expiry()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.created_at := now();
  new.expires_at := now() + make_interval(hours => greatest(1, coalesce((private.setting('delivery_otp_ttl_hours', '72'::jsonb))::text::int, 72)));
  new.used_at := null;
  return new;
end $$;
revoke all on function private.set_otp_expiry() from public;
drop trigger if exists trg_delivery_codes_expiry on public.delivery_codes;
create trigger trg_delivery_codes_expiry before insert on public.delivery_codes for each row execute function private.set_otp_expiry();
drop trigger if exists trg_order_delivery_codes_expiry on public.order_delivery_codes;
create trigger trg_order_delivery_codes_expiry before insert on public.order_delivery_codes for each row execute function private.set_otp_expiry();

create or replace function private.refresh_otp_expiry()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_exp timestamptz := now() + make_interval(hours => greatest(1, coalesce((private.setting('delivery_otp_ttl_hours', '72'::jsonb))::text::int, 72)));
begin
  if new.status = 'in_transit' and old.status is distinct from 'in_transit' then
    update public.delivery_codes set expires_at = v_exp where sub_order_id = new.id and used_at is null;
    update public.order_delivery_codes set expires_at = v_exp where order_id = new.order_id and used_at is null;
  end if;
  return null;
end $$;
revoke all on function private.refresh_otp_expiry() from public;
drop trigger if exists trg_sub_orders_otp_expiry on public.sub_orders;
create trigger trg_sub_orders_otp_expiry after update of status on public.sub_orders for each row execute function private.refresh_otp_expiry();

update public.delivery_codes       set expires_at = now() + interval '72 hours' where expires_at is null;
update public.order_delivery_codes set expires_at = now() + interval '72 hours' where expires_at is null;
alter table public.delivery_codes       alter column expires_at set not null;
alter table public.order_delivery_codes alter column expires_at set not null;

select private._patch_fn('public.confirm_delivery(uuid,text)',
  $o$select * into v_code from public.delivery_codes where sub_order_id = p_sub for update;$o$,
  $n$select * into v_code from public.delivery_codes where sub_order_id = p_sub for update;
  if not found then raise exception 'لا يوجد رمز تسليم لهذا الطلب؛ يلزم إصدار رمز جديد' using errcode = 'P0002'; end if;
  if v_code.used_at is not null then raise exception 'رمز التسليم مستخدم مسبقًا'; end if;
  if v_code.expires_at < now() then return jsonb_build_object('ok', false, 'message', 'انتهت صلاحية رمز التسليم؛ اطلب إصدار رمز جديد'); end if;$n$);
select private._patch_fn('public.confirm_delivery(uuid,text)',
  $o$perform private.apply_sub_status(v, 'delivered', 'تأكيد برمز OTP');$o$,
  $n$update public.delivery_codes set used_at = now() where sub_order_id = p_sub;
  perform private.apply_sub_status(v, 'delivered', 'تأكيد برمز OTP');$n$);
select private._patch_fn('public.confirm_order_delivery(uuid,text,numeric)',
  $o$select * into c from public.order_delivery_codes where order_id = p_order for update;$o$,
  $n$select * into c from public.order_delivery_codes where order_id = p_order for update;
  if not found then raise exception 'لا يوجد رمز تسليم لهذا الطلب؛ يلزم إصدار رمز جديد' using errcode = 'P0002'; end if;
  if c.used_at is not null then raise exception 'رمز التسليم مستخدم مسبقًا'; end if;
  if c.expires_at < now() then return jsonb_build_object('ok', false, 'message', 'انتهت صلاحية رمز التسليم؛ اطلب إصدار رمز جديد'); end if;$n$);
select private._patch_fn('public.confirm_order_delivery(uuid,text,numeric)',
  $o$for r in select * from public.sub_orders where order_id = p_order and status = 'in_transit' for update loop$o$,
  $n$update public.order_delivery_codes set used_at = now() where order_id = p_order;
  for r in select * from public.sub_orders where order_id = p_order and status = 'in_transit' for update loop$n$);

create or replace function public.reissue_delivery_code(p_order uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare o public.orders; v_n int := 0;
begin
  perform private.require_user();
  if not (private.is_hub() or private.is_admin()) then
    raise exception 'لا تملك صلاحية' using errcode = '42501';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'الطلب غير موجود' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.sub_orders where order_id = p_order and status in ('ready','handed_over','at_hub','in_transit')) then
    raise exception 'الطلب ليس في مرحلة تسليم';
  end if;
  if exists (select 1 from public.order_delivery_codes where order_id = p_order) then
    delete from public.order_delivery_codes where order_id = p_order and used_at is null;
    insert into public.order_delivery_codes (order_id, code) values (p_order, private.random_otp());
    v_n := 1;
  else
    with s as (select so.id from public.sub_orders so where so.order_id = p_order and so.status in ('ready','handed_over','in_transit'))
    delete from public.delivery_codes d using s where d.sub_order_id = s.id and d.used_at is null;
    insert into public.delivery_codes (sub_order_id, code)
      select so.id, private.random_otp() from public.sub_orders so
       where so.order_id = p_order and so.status in ('ready','handed_over','in_transit')
         and not exists (select 1 from public.delivery_codes d where d.sub_order_id = so.id);
    get diagnostics v_n = row_count;
  end if;
  insert into public.audit_logs (actor_id, action, entity, entity_id, new_data)
    values (auth.uid(), 'reissue_delivery_code', 'orders', p_order::text, jsonb_build_object('codes', v_n, 'order_no', o.order_no));
  perform private.notify((select user_id from public.orders where id = p_order), 'رمز تسليم جديد',
    'أُصدر رمز تسليم جديد لطلبك. افتح الطلب لعرضه، ولا تشاركه إلا عند الاستلام.', '/account/orders/' || p_order, 'order');
  return jsonb_build_object('ok', true, 'codes', v_n);
end $$;
revoke all on function public.reissue_delivery_code(uuid) from public, anon;
grant execute on function public.reissue_delivery_code(uuid) to authenticated;

select private._patch_fn('public.hub_dispatch_order(uuid,uuid)',
  $o$'رمز التسليم: ' || v_code || ' — لا تشاركه إلا عند الاستلام.'$o$,
  $n$'افتح الطلب لعرض رمز التسليم، ولا تشاركه إلا عند الاستلام.'$n$);

alter table public.order_payments add column if not exists currency char(3);
create unique index if not exists order_payments_channel_ref_uniq on public.order_payments (channel, lower(ref)) where status = 'confirmed' and ref is not null;
select private._patch_fn('public.admin_confirm_payment(uuid,text,numeric)', $o$declare o public.orders;$o$, $n$declare v_due numeric; o public.orders;$n$);
select private._patch_fn('public.admin_confirm_payment(uuid,text,numeric)',
  $o$if p_amount is not null and p_amount <= 0 then raise exception 'المبلغ غير صالح'; end if;$o$,
  $n$if p_amount is not null and p_amount <= 0 then raise exception 'المبلغ غير صالح'; end if;
  v_due := round(o.grand_total - coalesce((select sum(op.amount) from public.order_payments op where op.order_id = p_order and op.status = 'confirmed'), 0), 2);
  if v_due <= 0 then raise exception 'لا يوجد مبلغ مستحق على هذا الطلب'; end if;
  if p_amount is not null and round(p_amount, 2) <> v_due then
    raise exception 'المبلغ المُدخل (%) لا يطابق المستحق (% %). الدفعات الجزئية غير مفعّلة', p_amount, v_due, o.currency;
  end if;
  if exists (select 1 from public.order_payments op where op.channel = o.payment_channel and lower(op.ref) = lower(left(trim(p_ref), 120)) and op.status = 'confirmed') then
    raise exception 'رقم المرجع مستخدم في دفعة سابقة';
  end if;$n$);
select private._patch_fn('public.admin_confirm_payment(uuid,text,numeric)',
  $o$insert into public.order_payments (order_id, channel, amount, status, ref, recorded_by) values (p_order, o.payment_channel, coalesce(p_amount, o.grand_total), 'confirmed', left(trim(p_ref), 120), auth.uid());$o$,
  $n$insert into public.order_payments (order_id, channel, amount, status, ref, recorded_by, currency) values (p_order, o.payment_channel, v_due, 'confirmed', left(trim(p_ref), 120), auth.uid(), o.currency);$n$);

drop policy if exists "store or admin reads kyc" on storage.objects;
create policy "store or admin reads kyc" on storage.objects for select to authenticated
  using (bucket_id = 'kyc-documents'
         and ((private.uuid_or_null((storage.foldername(name))[1]) is not null
               and private.is_store_manager(private.uuid_or_null((storage.foldername(name))[1])))
              or private.is_admin()));

select private._patch_fn('private.check_request()',
  $o$when others then return;$o$,
  $n$when others then
  if v_rpc is not null and (v_rpc like 'admin\_%' or v_rpc = any (array['place_order','confirm_delivery','confirm_order_delivery','courier_pickup_batch','reissue_delivery_code','become_seller','apply_referral','redeem_reward','claim_gifts','claim_coupon_pack','invite_store_member','decide_return','merchant_reset_pickup_code'])) then
    raise log 'check_request fail-closed rpc=% err=%', v_rpc, sqlerrm;
    raise sqlstate 'PT503' using message = 'الخدمة غير متاحة مؤقتًا، حاول بعد قليل';
  end if;
  return;$n$);

alter table public.settlements add column if not exists paid_by uuid references public.profiles(id) on delete set null;
select private._patch_fn('public.admin_set_settlement_status(uuid,settlement_status,text)',
  $o$if p_status = 'paid' and coalesce(trim(p_ref), '') = '' then$o$,
  $n$if p_status = 'approved' and v.created_by = auth.uid() then
    raise exception 'فصل المهام: لا يعتمد منشئ التسوية تسويته؛ يلزم حساب مالي آخر' using errcode = '42501';
  end if;
  if p_status = 'paid' and (v.approved_by = auth.uid() or v.created_by = auth.uid()) then
    raise exception 'فصل المهام: منفّذ الدفع يجب أن يختلف عن منشئ التسوية ومعتمدها' using errcode = '42501';
  end if;
  if p_status = 'paid' and coalesce(trim(p_ref), '') = '' then$n$);
select private._patch_fn('public.admin_set_settlement_status(uuid,settlement_status,text)',
  $o$paid_at = case when p_status = 'paid' then now() else paid_at end,$o$,
  $n$paid_at = case when p_status = 'paid' then now() else paid_at end, paid_by = case when p_status = 'paid' then auth.uid() else paid_by end,$n$);

select private._patch_fn('private.is_hub()', $o$and ur.role = 'hub'))$o$, $n$and ur.role = 'hub') and private.mfa_ok())$n$);
update public.app_settings set value = 'true'::jsonb where key = 'admin_mfa_required';

create or replace function private.points_balance(p_user uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select greatest(0, coalesce(sum(amount), 0))::int from public.points_transactions where user_id = p_user and status = 'available'
$$;
select private._patch_fn('public.decide_return(uuid,return_status,text)',
  $o$elsif p_status = 'refunded' then$o$,
  $n$elsif p_status = 'refunded' then
    insert into public.points_transactions (user_id, amount, kind, status, ref_id, note, available_at)
    select o.user_id, -floor(pt.amount * (i.line_total / nullif(i.qty, 0) * v.qty) / nullif(o.grand_total - o.shipping_total, 0))::int, 'reversal', 'available', v.id, 'عكس نقاط مرتجع ' || o.order_no, now()
      from public.order_items i join public.orders o on o.id = i.order_id
      join public.points_transactions pt on pt.ref_id = o.id and pt.kind = 'purchase' and pt.user_id = o.user_id and pt.status <> 'void'
     where i.id = v.order_item_id
       and floor(pt.amount * (i.line_total / nullif(i.qty, 0) * v.qty) / nullif(o.grand_total - o.shipping_total, 0)) >= 1
       and not exists (select 1 from public.points_transactions x where x.kind = 'reversal' and x.ref_id = v.id);$n$);

create or replace function private.points_tx_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'سجل النقاط غير قابل للحذف؛ استخدم قيدًا عكسيًا';
  end if;
  if (new.id, new.user_id, new.amount, new.kind, new.ref_id, new.note, new.created_at)
     is distinct from (old.id, old.user_id, old.amount, old.kind, old.ref_id, old.note, old.created_at)
     or not (old.status = new.status or (old.status = 'pending' and new.status in ('available','void'))) then
    raise exception 'سجل النقاط غير قابل للتعديل؛ المسموح فقط اعتماد أو إلغاء حركة معلّقة';
  end if;
  return new;
end $$;
drop trigger if exists trg_points_tx_guard on public.points_transactions;
create trigger trg_points_tx_guard before update or delete on public.points_transactions for each row execute function private.points_tx_guard();

alter table public.coupon_redemptions add column if not exists terms jsonb;
create or replace function private.coupon_terms_snapshot()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select jsonb_build_object('code', c.code, 'issuer', c.issuer, 'store_id', c.store_id, 'type', c.type, 'value', c.value,
           'max_discount', c.max_discount, 'min_cart_value', c.min_cart_value, 'starts_at', c.starts_at, 'ends_at', c.ends_at,
           'usage_limit', c.usage_limit, 'per_user_limit', c.per_user_limit)
    into new.terms from public.coupons c where c.id = new.coupon_id;
  return new;
end $$;
revoke all on function private.coupon_terms_snapshot() from public;
drop trigger if exists trg_coupon_terms_snapshot on public.coupon_redemptions;
create trigger trg_coupon_terms_snapshot before insert on public.coupon_redemptions for each row execute function private.coupon_terms_snapshot();

drop function private._patch_fn(regprocedure, text, text);
