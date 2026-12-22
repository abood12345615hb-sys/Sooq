'use client';
import { useParams } from 'next/navigation';
import { Printer } from 'lucide-react';
import { useErp } from '@/hooks/use-erp';
import { fmtMoney, fmtQty } from '@/lib/erp/money';
import { formatDate } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/misc';

const TITLE: Record<string, string> = { sale: 'إيصال بيع', sale_return: 'إيصال مرتجع', purchase: 'فاتورة شراء' };

export default function Invoice() {
  const { id } = useParams<{ id: string }>();
  const e = useErp();
  const d = e.state.docs.find((x) => x.id === id);
  if (!d || !TITLE[d.kind]) return <EmptyState icon={<Printer />} title="المستند غير موجود على هذا الجهاز" />;
  const party = d.party_id ? e.state.parties[d.party_id] : null;
  return (
    <div className="mx-auto max-w-md">
      <style>{'@media print{header,aside,nav,[data-erp-hide]{display:none!important}body{background:#fff}}'}</style>
      <div className="mb-4 flex justify-end print:hidden"><Button onClick={() => window.print()}><Printer className="h-4 w-4" /> طباعة</Button></div>
      <article className="card p-6 print:shadow-none print:ring-0">
        <h1 className="text-center text-xl font-extrabold">{e.storeName}</h1>
        <p className="text-center text-sm text-ink-soft">{TITLE[d.kind]} · #{d.id.slice(0, 8)}</p>
        <p className="mt-1 text-center text-xs text-ink-muted">{formatDate(d.ts)}{party ? ` · ${party.name}` : ''}</p>
        <table className="mt-4 w-full text-sm">
          <thead><tr className="border-b text-xs text-ink-muted"><th className="py-1 text-start">الصنف</th><th>الكمية</th><th>السعر</th><th className="text-end">المبلغ</th></tr></thead>
          <tbody>{d.lines.map((l, i) => { const p = l.price ?? l.cost ?? 0; return <tr key={i} className="border-b border-dashed"><td className="py-1.5">{e.state.items[l.item_id]?.name ?? '—'}</td><td className="text-center">{fmtQty(l.qty)}</td><td className="text-center">{fmtMoney(p)}</td><td className="text-end">{fmtMoney(l.qty * p)}</td></tr>; })}</tbody>
        </table>
        <dl className="mt-3 space-y-1 text-sm">
          {d.discount > 0 && <div className="flex justify-between"><dt>الخصم</dt><dd>{fmtMoney(d.discount)}</dd></div>}
          <div className="flex justify-between text-base font-extrabold"><dt>الإجمالي</dt><dd>{fmtMoney(d.total)}</dd></div>
          <div className="flex justify-between"><dt>{d.kind === 'sale_return' ? 'المردود' : 'المدفوع'}</dt><dd>{fmtMoney(d.paid)}</dd></div>
          {d.total - d.paid > 0 && <div className="flex justify-between text-orange-700"><dt>المتبقي</dt><dd>{fmtMoney(d.total - d.paid)}</dd></div>}
        </dl>
        <p className="mt-4 text-center text-[11px] text-ink-muted">إيصال تنظيمي داخلي، وليس فاتورة ضريبية رسمية.</p>
      </article>
    </div>
  );
}
