'use client';
import { useEffect, useState } from 'react';
import { ArrowLeftRight, Link2 } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { useErp } from '@/hooks/use-erp';
import { fmtQty } from '@/lib/erp/money';
import { errorMessage } from '@/lib/utils';
import { PageHeader } from '@/components/dashboard/shell';
import { Table, Td } from '@/components/dashboard/widgets';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Modal } from '@/components/ui/misc';

type Offer = { id: string; status: string; inventory_levels: { qty_on_hand: number; qty_reserved: number; qty_available: number } | null; product_variants: { name: string; products: { name: string } } };

export default function Transfer() {
  const e = useErp();
  const sb = getSupabase();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [pend, setPend] = useState<Set<string>>(new Set());
  const [link, setLink] = useState<{ item: string; offer: string } | null>(null);
  const [form, setForm] = useState({ item: '', dir: 'out', qty: '' });
  const items = Object.values(e.state.items).filter((i) => !i.archived);
  const linked = items.filter((i) => i.linked_offer_id);

  useEffect(() => {
    e.storage.pending().then((p) => setPend(new Set(p.map((o) => o.id))));
  }, [e.pending, e.state.transfers]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!e.online || !e.storeId) return;
    sb.from('seller_offers').select('id,status, inventory_levels(qty_on_hand,qty_reserved,qty_available), product_variants(name, products(name))')
      .eq('store_id', e.storeId).neq('status', 'archived').then(({ data }: any) => setOffers((data ?? []) as Offer[]));
  }, [e.online, e.storeId, e.pending, sb]);
  const offerOf = (id?: string | null) => offers.find((o) => o.id === id);

  async function saveLink() {
    if (!link?.offer) return toast.error('اختر منتج المنصة');
    const it = e.state.items[link.item];
    if (items.some((i) => i.linked_offer_id === link.offer && i.id !== it.id)) return toast.error('هذا المنتج مربوط بصنف آخر');
    await e.addOp('item_upsert', { ...it, linked_offer_id: link.offer, version: it.version + 1 });
    setLink(null); toast.success('تم الربط');
  }

  async function transfer() {
    const it = e.state.items[form.item];
    const qty = Number(form.qty);
    if (!it?.linked_offer_id) return toast.error('اختر صنفًا مربوطًا بمنتج في المنصة');
    if (!Number.isInteger(qty) || qty <= 0) return toast.error('الكمية يجب أن تكون عددًا صحيحًا موجبًا');
    if (form.dir === 'out' && qty > (e.state.stock[it.id]?.qty ?? 0)) return toast.error('الكمية أكبر من رصيد محلك');
    const o = offerOf(it.linked_offer_id);
    if (form.dir === 'in' && o && qty > (o.inventory_levels?.qty_available ?? 0)) return toast.error(`المتاح للإرجاع في المنصة ${o.inventory_levels?.qty_available ?? 0} فقط (المحجوز لطلبات لا يُرجَع)`);
    try {
      await e.addOp(form.dir === 'out' ? 'transfer_out' : 'transfer_in', { item_id: it.id, qty });
      setForm({ ...form, qty: '' });
      toast.success(e.online ? 'أُرسل التحويل للتأكيد' : 'حُفظ التحويل وسيُؤكَّد عند عودة الاتصال');
    } catch (x) { toast.error(errorMessage(x)); }
  }

  const rec = Object.entries(e.state.transfers).reverse().slice(0, 30);
  return (
    <>
      <PageHeader title="التحويل بين محلك والمنصة" subtitle="حوّل كمية من مخزن محلك إلى مخزون المنصة لتُباع أونلاين، أو أعدها" />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card space-y-3 p-5">
          <h2 className="font-bold">تحويل كمية</h2>
          <Field label="الصنف (المربوط بالمنصة)"><Select value={form.item} onChange={(x) => setForm({ ...form, item: x.target.value })}><option value="">اختر</option>{linked.map((i) => <option key={i.id} value={i.id}>{i.name} — محلك {fmtQty(e.state.stock[i.id]?.qty ?? 0)}</option>)}</Select></Field>
          <Field label="الاتجاه"><Select value={form.dir} onChange={(x) => setForm({ ...form, dir: x.target.value })}><option value="out">من محلي → إلى المنصة</option><option value="in">من المنصة → إلى محلي</option></Select></Field>
          <Field label="الكمية (عدد صحيح)"><Input type="number" inputMode="numeric" min="1" step="1" value={form.qty} onChange={(x) => setForm({ ...form, qty: x.target.value })} /></Field>
          <Button className="w-full" disabled={!e.writable} onClick={transfer}><ArrowLeftRight className="h-4 w-4" /> تحويل</Button>
          <p className="text-xs text-ink-muted">يُخصم من محلك فورًا، ويؤكده الخادم عند الاتصال. إن رُفض (مثل عدم كفاية المتاح في المنصة) تُعاد الكمية لمحلك تلقائيًا.</p>
        </section>
        <section className="card p-5">
          <h2 className="mb-3 font-bold">ربط صنف بمنتج في المنصة</h2>
          {!e.online && <p className="mb-2 text-sm text-orange-700">يتطلب الربط اتصالًا بالإنترنت.</p>}
          <ul className="divide-y">
            {items.map((i) => {
              const o = offerOf(i.linked_offer_id);
              return (
                <li key={i.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span><b>{i.name}</b> {i.linked_offer_id ? <span className="text-ink-muted">↔ {o ? `${o.product_variants.products.name} (${o.product_variants.name}) · في المنصة ${o.inventory_levels?.qty_on_hand ?? 0}` : 'مربوط'}</span> : <span className="text-ink-muted">غير مربوط</span>}</span>
                  {e.writable && e.online && <Button size="sm" variant="outline" onClick={() => setLink({ item: i.id, offer: i.linked_offer_id ?? '' })}><Link2 className="h-4 w-4" /> {i.linked_offer_id ? 'تغيير' : 'ربط'}</Button>}
                </li>
              );
            })}
            {!items.length && <li className="py-6 text-center text-sm text-ink-muted">أضف أصنافًا من صفحة المخزن أولًا</li>}
          </ul>
        </section>
      </div>
      <h2 className="mb-2 mt-6 font-bold">آخر التحويلات</h2>
      <Table head={['الصنف', 'الاتجاه', 'الكمية', 'الحالة']} empty={!rec.length}>
        {rec.map(([id, t]) => {
          const why = e.rejections.find((r) => r.id === id)?.reason;
          return <tr key={id}><Td>{e.state.items[t.item_id]?.name}</Td><Td>{t.dir === 'out' ? 'محلي → المنصة' : 'المنصة → محلي'}</Td><Td>{fmtQty(t.qty)}</Td>
            <Td>{t.status === 'rejected' ? <span className="text-red-600">مرفوض{why ? `: ${why}` : ''} (أُعيدت الكمية)</span> : pend.has(id) ? <span className="text-orange-600">بانتظار المزامنة</span> : <span className="text-emerald-700">مؤكَّد</span>}</Td></tr>;
        })}
      </Table>
      <Modal open={!!link} onClose={() => setLink(null)} title="ربط بمنتج في المنصة">
        {link && <div className="space-y-3">
          <Field label="منتج المنصة"><Select value={link.offer} onChange={(x) => setLink({ ...link, offer: x.target.value })}><option value="">اختر</option>{offers.map((o) => <option key={o.id} value={o.id}>{o.product_variants.products.name} — {o.product_variants.name}</option>)}</Select></Field>
          {!offers.length && <p className="text-sm text-ink-muted">لا توجد منتجات في متجرك على المنصة. أضفها من «المنتجات» أولًا.</p>}
          <Button className="w-full" onClick={saveLink}>حفظ الربط</Button>
        </div>}
      </Modal>
    </>
  );
}
