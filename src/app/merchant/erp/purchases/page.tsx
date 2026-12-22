'use client';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/hooks/use-erp';
import { buildPurchase } from '@/lib/erp/project';
import { fmtMoney, r2 } from '@/lib/erp/money';
import { formatDate } from '@/lib/format';
import { PageHeader } from '@/components/dashboard/shell';
import { Table, Td } from '@/components/dashboard/widgets';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Modal } from '@/components/ui/misc';

type Row = { item_id: string; qty: string; cost: string };

export default function Purchases() {
  const e = useErp();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>([{ item_id: '', qty: '', cost: '' }]);
  const [supplier, setSupplier] = useState('');
  const [paid, setPaid] = useState('');
  const items = Object.values(e.state.items).filter((i) => !i.archived);
  const suppliers = Object.values(e.state.parties).filter((p) => p.kind === 'supplier');
  const docs = e.state.docs.filter((d) => d.kind === 'purchase').slice().reverse().slice(0, 50);
  const total = r2(rows.reduce((a, r) => a + r2((Number(r.qty) || 0) * (Number(r.cost) || 0)), 0));

  async function save() {
    const lines = rows.filter((r) => r.item_id).map((r) => ({ item_id: r.item_id, qty: Number(r.qty), cost: Number(r.cost) }));
    if (!lines.length || lines.some((l) => !(l.qty > 0) || !(l.cost >= 0))) return toast.error('أكمل الأصناف والكميات والتكلفة');
    const p = paid === '' ? total : Number(paid);
    if (!(p >= 0) || p > total) return toast.error('المدفوع غير صالح');
    if (p < total && !supplier) return toast.error('اختر موردًا لتسجيل المتبقي عليك');
    await e.addOp('purchase', buildPurchase({ party_id: supplier || null, lines, paid: p }));
    // تحديث آخر تكلفة معروفة في بطاقة الصنف (يظهر للتاجر ذي الصلاحية)
    setOpen(false); setRows([{ item_id: '', qty: '', cost: '' }]); setPaid(''); setSupplier('');
    toast.success('تم تسجيل فاتورة الشراء وزيادة المخزن');
  }
  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, k) => k === i ? { ...r, ...patch } : r));

  return (
    <>
      <PageHeader title="المشتريات" subtitle="فواتير الشراء تزيد المخزن وتحدّث متوسط التكلفة" actions={e.writable ? <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> فاتورة شراء</Button> : undefined} />
      <Table head={['التاريخ', 'المورد', 'الإجمالي', 'المدفوع', 'المتبقي']} empty={!docs.length}>
        {docs.map((d) => (
          <tr key={d.id}><Td>{formatDate(d.ts)}</Td><Td>{d.party_id ? e.state.parties[d.party_id]?.name : '—'}</Td><Td>{fmtMoney(d.total)}</Td><Td>{fmtMoney(d.paid)}</Td><Td>{fmtMoney(d.total - d.paid)}</Td></tr>
        ))}
      </Table>
      <Modal open={open} onClose={() => setOpen(false)} title="فاتورة شراء" wide>
        <div className="space-y-3">
          <Field label="المورد (اختياري، مطلوب عند الآجل)"><Select value={supplier} onChange={(x) => setSupplier(x.target.value)}><option value="">بدون مورد</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
          {rows.map((r, i) => (
            <div key={i} className="flex flex-wrap gap-2">
              <Select className="min-w-[160px] flex-1" value={r.item_id} onChange={(x) => set(i, { item_id: x.target.value })}><option value="">اختر صنفًا</option>{items.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}</Select>
              <Input className="w-24" type="number" inputMode="decimal" min="0" step="0.001" placeholder="الكمية" value={r.qty} onChange={(x) => set(i, { qty: x.target.value })} />
              <Input className="w-28" type="number" inputMode="decimal" min="0" step="0.01" placeholder="تكلفة الوحدة" value={r.cost} onChange={(x) => set(i, { cost: x.target.value })} />
              <Button size="icon" variant="ghost" onClick={() => setRows((rs) => rs.length > 1 ? rs.filter((_, k) => k !== i) : rs)}><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => setRows((rs) => [...rs, { item_id: '', qty: '', cost: '' }])}><Plus className="h-4 w-4" /> سطر</Button>
          <div className="flex items-center justify-between rounded-2xl bg-mist p-3"><b>الإجمالي</b><b>{fmtMoney(total)}</b></div>
          <Field label="المدفوع للمورد الآن" hint="اتركه فارغًا إن دفعت كامل المبلغ"><Input type="number" inputMode="decimal" min="0" step="0.01" value={paid} onChange={(x) => setPaid(x.target.value)} /></Field>
          <Button className="w-full" onClick={save}>حفظ الفاتورة</Button>
        </div>
      </Modal>
    </>
  );
}
