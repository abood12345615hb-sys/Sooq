-- 0027 — «محلي»: ربط اختياري لمبيعات المنصة بدفاتر التاجر (بلا أثر على مخزن المحل)

create table public.erp_store_settings (
  store_id            uuid primary key references public.stores(id) on delete cascade,
  link_platform_sales boolean not null default false,
  updated_at          timestamptz not null default now()
);
alter table public.erp_store_settings enable row level security;
alter table public.erp_store_settings force row level security;
revoke all on public.erp_store_settings from anon, authenticated;
grant select on public.erp_store_settings to authenticated;
create policy erp_read on public.erp_store_settings for select to authenticated
  using ((select private.store_perm(store_id, 'erp')) and (select private.erp_can_read(store_id)));

create or replace function public.erp_set_link(p_store uuid, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not private.is_store_manager(p_store) then raise exception 'لا تملك صلاحية' using errcode = '42501'; end if;
  if not private.erp_can_write(p_store) then raise exception 'ميزة «محلي» غير مفعّلة لمتجرك' using errcode = '42501'; end if;
  insert into public.erp_store_settings (store_id, link_platform_sales) values (p_store, p_on)
  on conflict (store_id) do update set link_platform_sales = excluded.link_platform_sales, updated_at = now();
end $$;
grant execute on function public.erp_set_link(uuid, boolean) to authenticated;

-- عند تسليم طلب فرعي: عملية platform_sale بمعرّف الطلب الفرعي نفسه (idempotent)، صافي ما يستحقه التاجر
create or replace function private.erp_on_delivered() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_row public.erp_ops;
begin
  if exists (select 1 from public.erp_store_settings where store_id = new.store_id and link_platform_sales)
     and private.erp_can_write(new.store_id) then
    insert into public.erp_ops (id, store_id, device_id, type, payload, client_ts)
    values (new.id, new.store_id, 'platform', 'platform_sale',
            jsonb_build_object('doc_id', new.id, 'total', new.merchant_net, 'ref', 'طلب المنصة ' || new.sub_no), now())
    on conflict (id) do nothing returning * into v_row;
    if v_row.id is not null then perform private.erp_apply(new.store_id, v_row); end if;
  end if;
  return null;
exception when others then
  return null; -- لا يجوز أن يفشل تسليم طلب بسبب «محلي»
end $$;
create trigger trg_erp_platform_sale after update of status on public.sub_orders
  for each row when (new.status = 'delivered' and old.status is distinct from 'delivered')
  execute function private.erp_on_delivered();
revoke execute on function private.erp_on_delivered() from anon, authenticated, public;
