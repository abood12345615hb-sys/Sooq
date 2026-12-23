-- تعديل كمية في السلة وإرجاع السلة المحدّثة في طلب واحد بدل طلبين متتاليين
create or replace function public.cart_update(p_offer uuid, p_qty integer, p_coupon text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  perform private.require_user();
  perform public.cart_set_item(p_offer, p_qty);
  return public.get_cart(p_coupon, null, 'delivery', 0);
end $$;
revoke all on function public.cart_update(uuid, integer, text) from public, anon;
grant execute on function public.cart_update(uuid, integer, text) to authenticated;
