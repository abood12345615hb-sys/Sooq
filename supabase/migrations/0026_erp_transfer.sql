-- 0026 — «محلي»: التحويل بين مخزن المحل ومخزن المنصة (الخادم هو الحَكَم)
-- transfer_out = خروج من المحل إلى المنصة (يزيد qty_on_hand)، transfer_in = رجوع من المنصة إلى المحل (يتطلب qty_available).

alter table public.inventory_movements drop constraint if exists inventory_movements_reason_check;
alter table public.inventory_movements add constraint inventory_movements_reason_check
  check (reason in ('initial','restock','adjustment','order_commit','order_cancel','return_restock','damage','erp_transfer_in','erp_transfer_out'));

create or replace function private.erp_do_transfer(p_store uuid, p_op public.erp_ops) returns void
language plpgsql security definer set search_path = '' as $$
declare p jsonb := p_op.payload; v_qty numeric := (p->>'qty')::numeric; v_offer uuid; v_lvl public.inventory_levels;
begin
  if v_qty is null or v_qty <= 0 or v_qty > 1000000 or v_qty <> trunc(v_qty) then raise exception 'كمية تحويل غير صالحة (عدد صحيح موجب)'; end if;
  select linked_offer_id into v_offer from public.erp_items where store_id = p_store and id = (p->>'item_id')::uuid;
  if v_offer is null then raise exception 'اربط الصنف بمنتج في المنصة أولًا'; end if;
  if not exists (select 1 from public.seller_offers where id = v_offer and store_id = p_store and status <> 'archived') then
    raise exception 'العرض المربوط غير متاح';
  end if;
  select * into v_lvl from public.inventory_levels where offer_id = v_offer for update;
  if p_op.type = 'transfer_out' then
    if v_lvl.offer_id is null then insert into public.inventory_levels (offer_id, qty_on_hand) values (v_offer, v_qty::int);
    else update public.inventory_levels set qty_on_hand = qty_on_hand + v_qty::int, updated_at = now() where offer_id = v_offer; end if;
    insert into public.inventory_movements (offer_id, delta_on_hand, reason, ref_id, actor_id, note)
    values (v_offer, v_qty::int, 'erp_transfer_in', p_op.id, p_op.actor_id, 'تحويل من مخزن المحل');
  else
    if v_lvl.offer_id is null or v_lvl.qty_available < v_qty then
      raise exception 'المتاح في المنصة (%) لا يكفي للإرجاع', coalesce(v_lvl.qty_available, 0);
    end if;
    update public.inventory_levels set qty_on_hand = qty_on_hand - v_qty::int, updated_at = now() where offer_id = v_offer;
    insert into public.inventory_movements (offer_id, delta_on_hand, reason, ref_id, actor_id, note)
    values (v_offer, -v_qty::int, 'erp_transfer_out', p_op.id, p_op.actor_id, 'إرجاع إلى مخزن المحل');
  end if;
end $$;
revoke execute on function private.erp_do_transfer(uuid, public.erp_ops) from anon, authenticated, public;
