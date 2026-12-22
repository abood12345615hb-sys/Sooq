-- 0024 — «محلي»: المزامنة (erp_sync / erp_pull) والإسقاط على الجداول المطبَّعة

-- مجموع الأسطر مع التحقق من كل سطر (الكمية والسعر ضمن حدود معقولة)
create or replace function private.erp_check_lines(p_lines jsonb, p_key text) returns numeric
language plpgsql immutable set search_path = '' as $$
declare v_sum numeric := 0; l jsonb; q numeric; pr numeric;
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 200 then
    raise exception 'أسطر المستند غير صالحة';
  end if;
  for l in select * from jsonb_array_elements(p_lines) loop
    q := (l->>'qty')::numeric; pr := coalesce((l->>p_key)::numeric, 0);
    if (l->>'item_id')::uuid is null or q is null or q <= 0 or q > 1000000 or pr < 0 or pr > 1000000000 then
      raise exception 'سطر غير صالح';
    end if;
    v_sum := v_sum + round(q * pr, 2);
  end loop;
  return v_sum;
end $$;

-- التحويل للمنصة: يُستبدل في 0026
create or replace function private.erp_do_transfer(p_store uuid, p_op public.erp_ops) returns void
language plpgsql security definer set search_path = '' as $$
begin raise exception 'التحويل غير متاح بعد'; end $$;

-- إسقاط عملية واحدة (بعد تسجيلها) على الجداول المطبَّعة؛ أي استثناء يرفض العملية كلها
create or replace function private.erp_apply(p_store uuid, o public.erp_ops) returns void
language plpgsql security definer set search_path = '' as $$
declare p jsonb := o.payload; v_total numeric; v_sum numeric; l jsonb; v_doc uuid; v_neg int;
begin
  case o.type
  when 'item_upsert' then
    if (p->>'linked_offer_id') is not null and not exists
       (select 1 from public.seller_offers so where so.id = (p->>'linked_offer_id')::uuid and so.store_id = p_store) then
      raise exception 'العرض المربوط لا يخص هذا المتجر';
    end if;
    insert into public.erp_items (store_id, id, name, barcode, unit, price, cost, min_qty, linked_offer_id, archived, version)
    values (p_store, (p->>'id')::uuid, p->>'name', nullif(p->>'barcode',''), coalesce(p->>'unit','قطعة'),
            coalesce((p->>'price')::numeric,0), coalesce((p->>'cost')::numeric,0), coalesce((p->>'min_qty')::numeric,0),
            nullif(p->>'linked_offer_id','')::uuid, coalesce((p->>'archived')::boolean,false), coalesce((p->>'version')::int,1))
    on conflict (store_id, id) do update set name = excluded.name, barcode = excluded.barcode, unit = excluded.unit,
      price = excluded.price, cost = excluded.cost, min_qty = excluded.min_qty, linked_offer_id = excluded.linked_offer_id,
      archived = excluded.archived, version = excluded.version, updated_at = now()
      where public.erp_items.version <= excluded.version;
  when 'party_upsert' then
    insert into public.erp_parties (store_id, id, name, phone, kind)
    values (p_store, (p->>'id')::uuid, p->>'name', nullif(p->>'phone',''), p->>'kind')
    on conflict (store_id, id) do update set name = excluded.name, phone = excluded.phone;
  when 'sale', 'sale_return', 'purchase' then
    v_doc := (p->>'doc_id')::uuid;
    v_sum := private.erp_check_lines(p->'lines', case when o.type = 'purchase' then 'cost' else 'price' end);
    v_total := (p->>'total')::numeric;
    if o.type = 'sale' then
      if abs(v_sum - coalesce((p->>'discount')::numeric,0) - v_total) > 0.02 then raise exception 'إجمالي البيع لا يطابق الأسطر'; end if;
      if (p->>'paid')::numeric < 0 or (p->>'paid')::numeric > v_total + 0.02 then raise exception 'المدفوع خارج الإجمالي'; end if;
    elsif o.type = 'sale_return' then
      if abs(v_sum - v_total) > 0.02 or (p->>'refund')::numeric < 0 or (p->>'refund')::numeric > v_total + 0.02 then raise exception 'مرتجع غير صالح'; end if;
    else
      if abs(v_sum - v_total) > 0.02 or (p->>'paid')::numeric < 0 or (p->>'paid')::numeric > v_total + 0.02 then raise exception 'فاتورة شراء غير صالحة'; end if;
    end if;
    insert into public.erp_docs (store_id, id, kind, ts, party_id, total, paid, discount, cogs, lines, note, op_id)
    values (p_store, v_doc, o.type, o.client_ts, nullif(p->>'party_id','')::uuid, v_total,
            case o.type when 'sale_return' then (p->>'refund')::numeric else (p->>'paid')::numeric end,
            coalesce((p->>'discount')::numeric,0), coalesce((p->>'cogs')::numeric,0), p->'lines', left(p->>'note',300), o.id);
    for l in select * from jsonb_array_elements(p->'lines') loop
      insert into public.erp_stock_moves (store_id, item_id, delta, reason, op_id, ts)
      values (p_store, (l->>'item_id')::uuid, (case o.type when 'sale' then -1 else 1 end) * (l->>'qty')::numeric, o.type, o.id, o.client_ts);
    end loop;
  when 'expense' then
    if (p->>'amount')::numeric <= 0 or (p->>'amount')::numeric > 1000000000 then raise exception 'مبلغ المصروف غير صالح'; end if;
    insert into public.erp_docs (store_id, id, kind, ts, total, paid, category, note, op_id)
    values (p_store, (p->>'doc_id')::uuid, 'expense', o.client_ts, (p->>'amount')::numeric, (p->>'amount')::numeric,
            left(p->>'category',60), left(p->>'note',300), o.id);
  when 'debt_payment' then
    if (p->>'amount')::numeric <= 0 or (p->>'amount')::numeric > 1000000000 or (p->>'direction') not in ('in','out') then
      raise exception 'دفعة غير صالحة';
    end if;
    insert into public.erp_docs (store_id, id, kind, ts, party_id, total, paid, op_id)
    values (p_store, (p->>'doc_id')::uuid, 'debt_payment', o.client_ts, (p->>'party_id')::uuid,
            (p->>'amount')::numeric, (p->>'amount')::numeric, o.id);
  when 'stock_adjust' then
    if (p->>'delta')::numeric = 0 or abs((p->>'delta')::numeric) > 1000000 or (p->>'reason') not in ('count','damage','initial','restock') then
      raise exception 'تعديل مخزون غير صالح';
    end if;
    insert into public.erp_stock_moves (store_id, item_id, delta, reason, op_id, ts)
    values (p_store, (p->>'item_id')::uuid, (p->>'delta')::numeric, 'adjust_' || (p->>'reason'), o.id, o.client_ts);
  when 'transfer_out', 'transfer_in' then
    perform private.erp_do_transfer(p_store, o);
    insert into public.erp_stock_moves (store_id, item_id, delta, reason, op_id, ts)
    values (p_store, (p->>'item_id')::uuid, (case o.type when 'transfer_out' then -1 else 1 end) * (p->>'qty')::numeric, o.type, o.id, o.client_ts);
  when 'transfer_reject' then
    null; -- عملية إعلامية: التحويل المرفوض لم يُسجَّل في الخادم أصلًا
  when 'platform_sale' then
    insert into public.erp_docs (store_id, id, kind, ts, total, note, op_id)
    values (p_store, (p->>'doc_id')::uuid, 'platform_sale', o.client_ts, (p->>'total')::numeric, left(p->>'ref',300), o.id);
  end case;
end $$;

-- مزامنة دفعة عمليات: لكل عملية نتيجة applied | duplicate | rejected
create or replace function public.erp_sync(p_store uuid, p_ops jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare e jsonb; r jsonb := '[]'::jsonb; v_id uuid; v_row public.erp_ops; v_exist uuid; v_ts timestamptz;
begin
  perform private.require_user();
  if not private.store_perm(p_store, 'erp') then raise exception 'لا تملك صلاحية «محلي»' using errcode = '42501'; end if;
  if not private.erp_can_write(p_store) then raise exception 'ميزة «محلي» غير مفعّلة لمتجرك حاليًا' using errcode = '42501'; end if;
  if p_ops is null or jsonb_typeof(p_ops) <> 'array' or jsonb_array_length(p_ops) > 200 then raise exception 'دفعة غير صالحة (الحد 200 عملية)'; end if;
  for e in select * from jsonb_array_elements(p_ops) loop
    v_id := null;
    begin
      v_id := (e->>'id')::uuid;
      v_ts := (e->>'client_ts')::timestamptz;
      if (e->>'type') = 'platform_sale' then raise exception 'نوع عملية غير مسموح'; end if;
      select store_id into v_exist from public.erp_ops where id = v_id;
      if v_exist is not null then
        if v_exist <> p_store then raise exception 'معرّف عملية غير صالح'; end if;
        r := r || jsonb_build_object('id', v_id, 'status', 'duplicate');
        continue;
      end if;
      insert into public.erp_ops (id, store_id, device_id, type, payload, client_ts, skew, actor_id)
      values (v_id, p_store, left(coalesce(e->>'device_id','?'), 64), e->>'type', e->'payload', v_ts,
              abs(extract(epoch from (now() - v_ts))) > 86400, auth.uid())
      returning * into v_row;
      perform private.erp_apply(p_store, v_row);
      r := r || jsonb_build_object('id', v_id, 'status', 'applied');
    exception when others then
      r := r || jsonb_build_object('id', v_id, 'status', 'rejected', 'reason', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('results', r);
end $$;

-- جلب العمليات الأحدث بمؤشر تسلسلي (يشمل ما فعلته الأجهزة الأخرى وعمليات المنصة)
create or replace function public.erp_pull(p_store uuid, p_since bigint default 0, p_limit int default 500)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_lim int := least(greatest(coalesce(p_limit, 500), 1), 500); v_ops jsonb; v_last bigint; v_more boolean;
begin
  perform private.require_user();
  if not private.store_perm(p_store, 'erp') then raise exception 'لا تملك صلاحية «محلي»' using errcode = '42501'; end if;
  if not private.erp_can_read(p_store) then raise exception 'ميزة «محلي» غير مفعّلة لمتجرك' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'store_id', store_id, 'device_id', device_id, 'type', type,
           'payload', payload, 'client_ts', client_ts, 'seq', seq) order by seq), '[]'::jsonb), coalesce(max(seq), p_since)
    into v_ops, v_last
    from (select * from public.erp_ops where store_id = p_store and seq > coalesce(p_since, 0) order by seq limit v_lim) x;
  select exists (select 1 from public.erp_ops where store_id = p_store and seq > v_last) into v_more;
  return jsonb_build_object('ops', v_ops, 'last_seq', v_last, 'more', v_more);
end $$;

grant execute on function public.erp_sync(uuid, jsonb), public.erp_pull(uuid, bigint, int) to authenticated;
revoke execute on function private.erp_apply(uuid, public.erp_ops), private.erp_check_lines(jsonb, text),
  private.erp_do_transfer(uuid, public.erp_ops) from anon, authenticated, public;
