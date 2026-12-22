'use client';
import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Minus, Plus, Trash2, Receipt } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/hooks/use-erp';
import { buildSale, buildReturn } from '@/lib/erp/project';
import { fmtMoney, fmtQty, r2 } from '@/lib/erp/money';
import { PageHeader } from '@/components/dashboard/shell';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';

type Row = { item_id: string; qty: number; price: number };

export default function Pos() {
  const e = useErp();
  const [mode, setMode] = useState<'sale' | 'return'>('sale');
  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useState('');
  const [discount, setDiscount] = useState('');
  const [party, setParty] = useState('');
  const [paid, setPaid] = useState<string | null>(null); // null = المبلغ كاملًا
  const [last, setLast] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const items = Object.values(e.state.items).filter((i) => !i.archived);
  const hits = useMemo(() => (q ? items.filter((i) => i.name.includes(q) || i.barcode === q).slice(0, 6) : []), [q, items]);
  const customers = Object.values(e.state.parties).filter((p) => p.kind === 'customer');
  const gross = r2(rows.reduce((a, r) => a + r2(r.qty * r.price), 0));
  const disc = mode === 'sale' ? Math.min(Math.max(Number(discount) || 0, 0), gross) : 0;
  const total = r2(gross - disc);
  const pay = paid === null ? total : Math.min(Math.max(Number(paid) || 0, 0), total);
  const remaining = r2(total - pay);

  const add = (id: string) => {
    const it = e.state.items[id]; if (!it) return;
    setRows((rs) => rs.some((r) => r.item_id === id) ? rs.map((r) => r.item_id === id ? { ...r, qty: r2(r.qty + 1) } : r) : [...rs, { item_id: id, qty: 1, price: it.price }]);
    setQ(''); searchRef.current?.focus();
  };
  const onEnter = () => {
    const exact = items.find((i) => i.barcode && i.barcode === q.trim());
    if (exact) add(exact.id); else if (hits.length === 1) add(hits[0].id);
  };
  const setRow = (id: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => r.item_id === id ? { ...r, ...patch } : r));

  async function submit() {
    if (!rows.length) return toast.error('أضف أصنافًا أولًا');
    if (rows.some((r) => !(r.qty > 0) || !(r.price >= 0))) return toast.error('كمية أو سعر غير صالح');
    if (remaining > 0 && !party && mode === 'sale') return toast.error('اختر عميلًا لتسجيل المبلغ الآجل عليه');
    const lines = rows.map((r) => ({ item_id: r.item_id, qty: r.qty, price: r.price }));
    const op = mode === 'sale'
      ? await e.addOp('sale', buildSale(e.state, { party_id: party || null, lines, discount: disc, paid: pay }))
      : await e.addOp('sale_return', buildReturn(e.state, { party_id: party || null, lines, refund: pay }));
    setLast(op.payload.doc_id); setRows([]); setDiscount(''); setPaid(null); setParty('');
    toast.success(mode === 'sale' ? 'تم البيع' : 'تم تسجيل المرتجع');
  }

  return (
    <>
      <PageHeader title={mode === 'sale' ? 'بيع سريع' : 'مرتجع من عميل'} subtitle="اكتب الاسم أو امسح الباركود ثم Enter" actions={
        <div className="flex gap-2">
          <Button variant={mode === 'sale' ? 'primary' : 'outline'} size="sm" onClick={() => setMode('sale')}>بيع</Button>
          <Button variant={mode === 'return' ? 'primary' : 'outline'} size="sm" onClick={() => setMode('return')}>مرتجع</Button>
        </div>} />
      {last && <div className="mb-4 flex items-center gap-3 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-800 ring-1 ring-emerald-200"><Receipt className="h-4 w-4" /> تم الحفظ. <Link href={`/merchant/erp/invoice/${last}`} className="font-bold underline">عرض/طباعة الإيصال</Link></div>}
      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <section className="card p-4">
          <div className="relative">
            <Input ref={searchRef} autoFocus value={q} onChange={(x) => setQ(x.target.value)} onKeyDown={(x) => x.key === 'Enter' && onEnter()} placeholder="اسم الصنف أو الباركود" disabled={!e.writable} />
            {hits.length > 0 && (
              <ul className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-2xl bg-white shadow-lift ring-1 ring-slate-900/10">
                {hits.map((h) => <li key={h.id}><button className="flex w-full justify-between px-4 py-2.5 text-start hover:bg-mist" onClick={() => add(h.id)}><span>{h.name}</span><span className="text-ink-muted">{fmtMoney(h.price)} · متوفر {fmtQty(e.state.stock[h.id]?.qty ?? 0)}</span></button></li>)}
              </ul>
            )}
          </div>
          <div className="mt-4 space-y-2">
            {rows.map((r) => {
              const it = e.state.items[r.item_id]; const stock = e.state.stock[r.item_id]?.qty ?? 0;
              return (
                <div key={r.item_id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-line p-3">
                  <div className="min-w-[140px] flex-1"><b>{it?.name}</b>{mode === 'sale' && stock < r.qty && <p className="text-xs text-orange-600">الرصيد المحلي أقل من الكمية (سيُسجَّل ويحتاج جردًا)</p>}</div>
                  <Button size="icon" variant="outline" onClick={() => setRow(r.item_id, { qty: Math.max(r2(r.qty - 1), 0.001) })}><Minus className="h-4 w-4" /></Button>
                  <Input className="w-24 text-center" type="number" inputMode="decimal" min="0" step="0.001" value={r.qty} onChange={(x) => setRow(r.item_id, { qty: Number(x.target.value) })} />
                  <Button size="icon" variant="outline" onClick={() => setRow(r.item_id, { qty: r2(r.qty + 1) })}><Plus className="h-4 w-4" /></Button>
                  <Input className="w-28" type="number" inputMode="decimal" min="0" step="0.01" value={r.price} onChange={(x) => setRow(r.item_id, { price: Number(x.target.value) })} />
                  <span className="w-24 text-end font-bold">{fmtMoney(r.qty * r.price)}</span>
                  <Button size="icon" variant="ghost" onClick={() => setRows((rs) => rs.filter((z) => z.item_id !== r.item_id))}><Trash2 className="h-4 w-4" /></Button>
                </div>
              );
            })}
            {!rows.length && <p className="py-10 text-center text-sm text-ink-muted">السلة فارغة</p>}
          </div>
        </section>

        <section className="card h-fit space-y-3 p-4">
          {mode === 'sale' && <Field label="خصم على الفاتورة"><Input type="number" inputMode="decimal" min="0" step="0.01" value={discount} onChange={(x) => setDiscount(x.target.value)} /></Field>}
          <Field label={mode === 'sale' ? 'العميل (مطلوب عند الآجل)' : 'العميل (اختياري)'}>
            <Select value={party} onChange={(x) => setParty(x.target.value)}><option value="">بدون عميل (نقدًا)</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          </Field>
          <div className="rounded-2xl bg-mist p-4">
            <div className="flex justify-between text-sm"><span>المجموع</span><span>{fmtMoney(gross)}</span></div>
            {disc > 0 && <div className="flex justify-between text-sm"><span>الخصم</span><span>-{fmtMoney(disc)}</span></div>}
            <div className="mt-1 flex justify-between text-lg font-extrabold"><span>الإجمالي</span><span>{fmtMoney(total)}</span></div>
          </div>
          <Field label={mode === 'sale' ? 'المدفوع الآن' : 'المبلغ المردود نقدًا'}>
            <div className="flex gap-2">
              <Input type="number" inputMode="decimal" min="0" step="0.01" value={paid ?? total} onChange={(x) => setPaid(x.target.value)} />
              {mode === 'sale' && <Button variant="outline" onClick={() => setPaid('0')}>آجل</Button>}
            </div>
          </Field>
          {remaining > 0 && <p className="text-sm text-orange-700">{mode === 'sale' ? 'يُسجَّل على العميل' : 'يُخصم من دين العميل'}: {fmtMoney(remaining)}</p>}
          <Button className="w-full" size="lg" disabled={!e.writable || !rows.length} onClick={submit}>{mode === 'sale' ? 'إتمام البيع' : 'تسجيل المرتجع'}</Button>
        </section>
      </div>
    </>
  );
}
