'use client';
import { useMemo, useState } from 'react';
import { Plus, SlidersHorizontal, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/hooks/use-erp';
import { fmtMoney, fmtQty } from '@/lib/erp/money';
import type { Item } from '@/lib/erp/types';
import { PageHeader } from '@/components/dashboard/shell';
import { Table, Td } from '@/components/dashboard/widgets';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Modal } from '@/components/ui/misc';

type Draft = { id?: string; name: string; barcode: string; unit: string; price: string; cost: string; min_qty: string; initial: string };
const blank: Draft = { name: '', barcode: '', unit: 'قطعة', price: '', cost: '', min_qty: '0', initial: '' };

export default function Stock() {
  const e = useErp();
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [adj, setAdj] = useState<{ item: Item; qty: string; reason: string } | null>(null);
  const items = useMemo(() => Object.values(e.state.items).filter((i) => !i.archived && (!q || i.name.includes(q) || i.barcode?.includes(q))).sort((a, b) => a.name.localeCompare(b.name, 'ar')), [e.state.items, q]);

  async function save() {
    if (!draft) return;
    const price = Number(draft.price), cost = Number(draft.cost || 0), min = Number(draft.min_qty || 0);
    if (!draft.name.trim()) return toast.error('اكتب اسم الصنف');
    if (!(price >= 0) || !(cost >= 0) || !(min >= 0)) return toast.error('أرقام غير صالحة');
    const code = draft.barcode.trim();
    if (code && Object.values(e.state.items).some((i) => !i.archived && i.barcode === code && i.id !== draft.id)) return toast.error('هذا الباركود مستخدم لصنف آخر');
    const prev = draft.id ? e.state.items[draft.id] : undefined;
    const id = draft.id ?? crypto.randomUUID();
    await e.addOp('item_upsert', { ...prev, id, name: draft.name.trim(), barcode: code || null, unit: draft.unit || 'قطعة', price, cost, min_qty: min, version: (prev?.version ?? 0) + 1 });
    const init = Number(draft.initial);
    if (!prev && init > 0) await e.addOp('stock_adjust', { item_id: id, delta: init, reason: 'initial' });
    setDraft(null); toast.success('تم الحفظ');
  }

  async function adjust() {
    if (!adj) return;
    const counted = Number(adj.qty);
    if (!Number.isFinite(counted) || counted < 0) return toast.error('كمية غير صالحة');
    const cur = e.state.stock[adj.item.id]?.qty ?? 0;
    const delta = adj.reason === 'count' ? counted - cur : -counted; // الجرد: الكمية الفعلية؛ التالف: كمية الإنقاص
    if (delta === 0) return setAdj(null);
    await e.addOp('stock_adjust', { item_id: adj.item.id, delta, reason: adj.reason });
    setAdj(null); toast.success('تم تعديل المخزن');
  }

  return (
    <>
      <PageHeader title="المخزن الرئيسي" subtitle="كميات محلك الفعلي. ما تحوّله للمنصة يُخصم من هنا" actions={e.writable ? <Button onClick={() => setDraft({ ...blank })}><Plus className="h-4 w-4" /> صنف جديد</Button> : undefined} />
      <Input className="mb-4 max-w-sm" placeholder="ابحث بالاسم أو الباركود" value={q} onChange={(x) => setQ(x.target.value)} />
      <Table head={['الصنف', 'الباركود', 'السعر', ...(e.showCost ? ['التكلفة'] : []), 'الكمية', '']} empty={!items.length}>
        {items.map((i) => {
          const s = e.state.stock[i.id]; const qty = s?.qty ?? 0;
          return (
            <tr key={i.id}>
              <Td><b>{i.name}</b> <span className="text-xs text-ink-muted">({i.unit})</span></Td>
              <Td dir="ltr">{i.barcode ?? '—'}</Td>
              <Td>{fmtMoney(i.price)}</Td>
              {e.showCost && <Td>{fmtMoney(s?.avgCost ?? i.cost)}</Td>}
              <Td>
                <span className={qty <= i.min_qty ? 'font-bold text-red-600' : ''}>{fmtQty(qty)}</span>
                {s?.needsCount && <span title="رصيد سالب: يحتاج جردًا" className="ms-2 inline-flex items-center gap-1 text-xs text-orange-600"><AlertTriangle className="h-3.5 w-3.5" />جرد</span>}
              </Td>
              <Td>
                {e.writable && <div className="flex gap-1">
                  <Button size="sm" variant="outline" onClick={() => setDraft({ id: i.id, name: i.name, barcode: i.barcode ?? '', unit: i.unit, price: String(i.price), cost: String(i.cost), min_qty: String(i.min_qty), initial: '' })}>تعديل</Button>
                  <Button size="sm" variant="ghost" onClick={() => setAdj({ item: i, qty: String(qty), reason: 'count' })}><SlidersHorizontal className="h-4 w-4" /> جرد</Button>
                </div>}
              </Td>
            </tr>
          );
        })}
      </Table>

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? 'تعديل صنف' : 'صنف جديد'}>
        {draft && (
          <div className="space-y-3">
            <Field label="اسم الصنف"><Input value={draft.name} onChange={(x) => setDraft({ ...draft, name: x.target.value })} autoFocus /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="الباركود (اختياري)"><Input dir="ltr" value={draft.barcode} onChange={(x) => setDraft({ ...draft, barcode: x.target.value })} /></Field>
              <Field label="الوحدة"><Input value={draft.unit} onChange={(x) => setDraft({ ...draft, unit: x.target.value })} placeholder="قطعة، كغ، لتر" /></Field>
              <Field label="سعر البيع"><Input type="number" inputMode="decimal" min="0" step="0.01" value={draft.price} onChange={(x) => setDraft({ ...draft, price: x.target.value })} /></Field>
              {e.showCost && <Field label="التكلفة المبدئية"><Input type="number" inputMode="decimal" min="0" step="0.01" value={draft.cost} onChange={(x) => setDraft({ ...draft, cost: x.target.value })} /></Field>}
              <Field label="حد النقص"><Input type="number" inputMode="decimal" min="0" step="0.001" value={draft.min_qty} onChange={(x) => setDraft({ ...draft, min_qty: x.target.value })} /></Field>
              {!draft.id && <Field label="الكمية الحالية"><Input type="number" inputMode="decimal" min="0" step="0.001" value={draft.initial} onChange={(x) => setDraft({ ...draft, initial: x.target.value })} /></Field>}
            </div>
            <Button className="w-full" onClick={save}>حفظ</Button>
          </div>
        )}
      </Modal>

      <Modal open={!!adj} onClose={() => setAdj(null)} title={adj ? `تعديل مخزن: ${adj.item.name}` : ''}>
        {adj && (
          <div className="space-y-3">
            <Field label="نوع التعديل"><Select value={adj.reason} onChange={(x) => setAdj({ ...adj, reason: x.target.value, qty: x.target.value === 'count' ? String(e.state.stock[adj.item.id]?.qty ?? 0) : '' })}>
              <option value="count">جرد (الكمية الفعلية الآن)</option><option value="damage">تالف / مفقود (الكمية التي تُنقص)</option>
            </Select></Field>
            <Field label={adj.reason === 'count' ? 'الكمية الفعلية' : 'الكمية التالفة'}><Input type="number" inputMode="decimal" min="0" step="0.001" value={adj.qty} onChange={(x) => setAdj({ ...adj, qty: x.target.value })} /></Field>
            <Button className="w-full" onClick={adjust}>تأكيد</Button>
          </div>
        )}
      </Modal>
    </>
  );
}
