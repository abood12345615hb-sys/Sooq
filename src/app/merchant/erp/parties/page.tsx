'use client';
import { useState } from 'react';
import { Plus, HandCoins } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/hooks/use-erp';
import { fmtMoney } from '@/lib/erp/money';
import { debts } from '@/lib/erp/reports';
import type { Party } from '@/lib/erp/types';
import { PageHeader } from '@/components/dashboard/shell';
import { Table, Td, Tabs } from '@/components/dashboard/widgets';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Modal } from '@/components/ui/misc';

export default function Parties() {
  const e = useErp();
  const [tab, setTab] = useState<'customer' | 'supplier'>('customer');
  const [add, setAdd] = useState<{ name: string; phone: string } | null>(null);
  const [pay, setPay] = useState<{ p: Party; amount: string } | null>(null);
  const list = Object.values(e.state.parties).filter((p) => p.kind === tab).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  const ages = new Map(debts(e.state, new Date().toISOString()).map((d) => [d.party_id, d.ageDays]));

  async function saveParty() {
    if (!add?.name.trim()) return toast.error('اكتب الاسم');
    await e.addOp('party_upsert', { id: crypto.randomUUID(), name: add.name.trim(), phone: add.phone.trim() || null, kind: tab });
    setAdd(null); toast.success('تمت الإضافة');
  }
  async function savePay() {
    if (!pay) return;
    const v = Number(pay.amount);
    const bal = e.state.balance[pay.p.id] ?? 0;
    if (!(v > 0)) return toast.error('اكتب مبلغًا صحيحًا');
    if (v > bal) return toast.error(`المبلغ أكبر من الرصيد (${fmtMoney(bal)})`);
    await e.addOp('debt_payment', { doc_id: crypto.randomUUID(), party_id: pay.p.id, amount: v, direction: tab === 'customer' ? 'in' : 'out' });
    setPay(null); toast.success('سُجّلت الدفعة');
  }

  return (
    <>
      <PageHeader title="العملاء والموردون" subtitle="دفتر الديون: ما لك وما عليك" actions={e.writable ? <Button onClick={() => setAdd({ name: '', phone: '' })}><Plus className="h-4 w-4" /> {tab === 'customer' ? 'عميل' : 'مورد'}</Button> : undefined} />
      <Tabs tabs={[{ v: 'customer', l: 'العملاء' }, { v: 'supplier', l: 'الموردون' }]} value={tab} onChange={(v) => setTab(v as 'customer' | 'supplier')} />
      <Table head={['الاسم', 'الهاتف', tab === 'customer' ? 'عليه لك' : 'عليك له', 'عمر الدين', '']} empty={!list.length}>
        {list.map((p) => {
          const b = e.state.balance[p.id] ?? 0;
          return (
            <tr key={p.id}>
              <Td><b>{p.name}</b></Td><Td dir="ltr">{p.phone ?? '—'}</Td>
              <Td className={b > 0 ? 'font-bold text-orange-700' : ''}>{fmtMoney(b)}</Td>
              <Td>{b > 0 ? `${ages.get(p.id) ?? 0} يوم` : '—'}</Td>
              <Td>{e.writable && b > 0 && <Button size="sm" variant="outline" onClick={() => setPay({ p, amount: '' })}><HandCoins className="h-4 w-4" /> {tab === 'customer' ? 'تحصيل' : 'سداد'}</Button>}</Td>
            </tr>
          );
        })}
      </Table>
      <Modal open={!!add} onClose={() => setAdd(null)} title={tab === 'customer' ? 'عميل جديد' : 'مورد جديد'}>
        {add && <div className="space-y-3">
          <Field label="الاسم"><Input autoFocus value={add.name} onChange={(x) => setAdd({ ...add, name: x.target.value })} /></Field>
          <Field label="الهاتف (اختياري)"><Input dir="ltr" value={add.phone} onChange={(x) => setAdd({ ...add, phone: x.target.value })} /></Field>
          <Button className="w-full" onClick={saveParty}>حفظ</Button>
        </div>}
      </Modal>
      <Modal open={!!pay} onClose={() => setPay(null)} title={pay ? `${tab === 'customer' ? 'تحصيل من' : 'سداد إلى'} ${pay.p.name}` : ''}>
        {pay && <div className="space-y-3">
          <p className="text-sm text-ink-soft">الرصيد الحالي: <b>{fmtMoney(e.state.balance[pay.p.id] ?? 0)}</b></p>
          <Field label="المبلغ"><Input autoFocus type="number" inputMode="decimal" min="0" step="0.01" value={pay.amount} onChange={(x) => setPay({ ...pay, amount: x.target.value })} /></Field>
          <Button className="w-full" onClick={savePay}>تأكيد</Button>
        </div>}
      </Modal>
    </>
  );
}
