'use client';
import { useState } from 'react';
import { Download } from 'lucide-react';
import { useErp } from '@/hooks/use-erp';
import { fmtMoney, fmtQty } from '@/lib/erp/money';
import { dailyCash, profit, debts, lowStock, dayOf } from '@/lib/erp/reports';
import { PageHeader } from '@/components/dashboard/shell';
import { Table, Td } from '@/components/dashboard/widgets';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';

const KIND: Record<string, string> = { sale: 'بيع', sale_return: 'مرتجع', purchase: 'شراء', expense: 'مصروف', debt_payment: 'دفعة دين', platform_sale: 'مبيعات المنصة' };

export default function Reports() {
  const e = useErp();
  const today = dayOf(new Date().toISOString());
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const cash = dailyCash(e.state, to);
  const pr = profit(e.state, from, to);
  const low = lowStock(e.state);
  const owed = debts(e.state, new Date().toISOString());

  function exportCsv() {
    const rows = [['التاريخ', 'النوع', 'الإجمالي', 'المدفوع', 'الخصم', 'التصنيف/ملاحظة']];
    for (const d of e.state.docs) { const day = dayOf(d.ts); if (day >= from && day <= to) rows.push([day, KIND[d.kind] ?? d.kind, String(d.total), String(d.paid), String(d.discount), d.category ?? d.note ?? '']); }
    const csv = '﻿' + rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = `mahalli-${from}_${to}.csv`; a.click();
  }

  return (
    <>
      <PageHeader title="التقارير" subtitle="تُحسب على جهازك فتعمل دون إنترنت" actions={<Button variant="outline" onClick={exportCsv}><Download className="h-4 w-4" /> تصدير CSV</Button>} />
      <div className="mb-4 flex flex-wrap gap-3">
        <Field label="من"><Input type="date" value={from} onChange={(x) => setFrom(x.target.value)} /></Field>
        <Field label="إلى"><Input type="date" value={to} onChange={(x) => setTo(x.target.value)} /></Field>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-3 font-bold">صندوق يوم {to}</h2>
          <dl className="space-y-1 text-sm"><div className="flex justify-between"><dt>داخل</dt><dd>{fmtMoney(cash.in)}</dd></div><div className="flex justify-between"><dt>خارج</dt><dd>{fmtMoney(cash.out)}</dd></div><div className="flex justify-between border-t pt-1 font-bold"><dt>الصافي</dt><dd>{fmtMoney(cash.net)}</dd></div></dl>
        </section>
        <section className="card p-5">
          <h2 className="mb-3 font-bold">الأرباح والخسائر المبسطة</h2>
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between"><dt>المبيعات (بعد المرتجعات)</dt><dd>{fmtMoney(pr.revenue)}</dd></div>
            {e.showCost && <div className="flex justify-between"><dt>تكلفة البضاعة</dt><dd>{fmtMoney(pr.cogs)}</dd></div>}
            <div className="flex justify-between"><dt>المصروفات</dt><dd>{fmtMoney(pr.expenses)}</dd></div>
            {e.showCost ? <div className="flex justify-between border-t pt-1 font-bold"><dt>الربح</dt><dd className={pr.profit < 0 ? 'text-red-600' : 'text-emerald-700'}>{fmtMoney(pr.profit)}</dd></div> : <p className="pt-1 text-xs text-ink-muted">الأرباح تظهر لمن لديه صلاحية «المالية».</p>}
          </dl>
          <p className="mt-3 text-xs text-ink-muted">التكلفة مثبّتة لحظة كل بيع بالمتوسط المرجح. مبيعات المنصة تُحتسب بصافي ما تستحقه.</p>
        </section>
      </div>
      <h2 className="mb-2 mt-6 font-bold">أصناف ناقصة</h2>
      <Table head={['الصنف', 'الكمية', 'حد النقص']} empty={!low.length}>{low.map((i) => <tr key={i.id}><Td>{i.name}</Td><Td className="font-bold text-red-600">{fmtQty(e.state.stock[i.id]?.qty ?? 0)}</Td><Td>{fmtQty(i.min_qty)}</Td></tr>)}</Table>
      <h2 className="mb-2 mt-6 font-bold">أعمار الديون</h2>
      <Table head={['الطرف', 'النوع', 'الرصيد', 'العمر']} empty={!owed.length}>{owed.map((d) => <tr key={d.party_id}><Td>{d.name}</Td><Td>{d.kind === 'supplier' ? 'مورد (عليك)' : 'عميل (لك)'}</Td><Td>{fmtMoney(d.balance)}</Td><Td className={d.ageDays > 30 ? 'font-bold text-red-600' : ''}>{d.ageDays} يوم</Td></tr>)}</Table>
    </>
  );
}
