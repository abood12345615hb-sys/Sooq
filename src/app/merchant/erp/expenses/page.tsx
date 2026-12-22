'use client';
import { useState } from 'react';
import { toast } from 'sonner';
import { useErp } from '@/hooks/use-erp';
import { fmtMoney } from '@/lib/erp/money';
import { dayOf } from '@/lib/erp/reports';
import { formatDate } from '@/lib/format';
import { PageHeader } from '@/components/dashboard/shell';
import { Table, Td } from '@/components/dashboard/widgets';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';

const CATS = ['إيجار', 'كهرباء وماء', 'رواتب', 'نقل', 'صيانة', 'اتصالات', 'متفرقات'];

export default function Expenses() {
  const e = useErp();
  const [amount, setAmount] = useState('');
  const [cat, setCat] = useState('');
  const [note, setNote] = useState('');
  const docs = e.state.docs.filter((d) => d.kind === 'expense').slice().reverse().slice(0, 60);
  const today = dayOf(new Date().toISOString());
  const todayTotal = docs.filter((d) => dayOf(d.ts) === today).reduce((a, d) => a + d.total, 0);

  async function save() {
    const v = Number(amount);
    if (!(v > 0)) return toast.error('اكتب مبلغًا صحيحًا');
    if (!cat.trim()) return toast.error('اختر تصنيف المصروف');
    await e.addOp('expense', { doc_id: crypto.randomUUID(), amount: v, category: cat.trim(), note: note.trim() || null });
    setAmount(''); setNote(''); toast.success('سُجّل المصروف');
  }
  return (
    <>
      <PageHeader title="المصروفات" subtitle={`مصروفات اليوم: ${fmtMoney(todayTotal)}`} />
      {e.writable && (
        <section className="card mb-4 grid gap-3 p-4 sm:grid-cols-[140px_1fr_1fr_auto] sm:items-end">
          <Field label="المبلغ"><Input type="number" inputMode="decimal" min="0" step="0.01" value={amount} onChange={(x) => setAmount(x.target.value)} /></Field>
          <Field label="التصنيف"><Input list="erp-cats" value={cat} onChange={(x) => setCat(x.target.value)} /><datalist id="erp-cats">{CATS.map((c) => <option key={c} value={c} />)}</datalist></Field>
          <Field label="ملاحظة"><Input value={note} onChange={(x) => setNote(x.target.value)} /></Field>
          <Button onClick={save}>تسجيل</Button>
        </section>
      )}
      <Table head={['التاريخ', 'التصنيف', 'المبلغ', 'ملاحظة']} empty={!docs.length}>
        {docs.map((d) => <tr key={d.id}><Td>{formatDate(d.ts)}</Td><Td>{d.category}</Td><Td>{fmtMoney(d.total)}</Td><Td>{d.note ?? '—'}</Td></tr>)}
      </Table>
    </>
  );
}
