'use client';
import { PaidInYer, useMoney } from '@/hooks/use-settings';
import type { CartData } from '@/lib/types';

export function OrderSummary({ cart, children }: { cart: CartData; children?: React.ReactNode }) {
  const money = useMoney();
  const t = cart.totals;
  return (
    <div className="card space-y-3 p-5">
      <h2 className="text-lg font-bold">ملخص الطلب</h2>
      <Row label={`المنتجات (${cart.count})`} value={money(t.original_subtotal)} />
      {t.merchant_discount > 0 && <Row label="الخصم" value={`- ${money(t.merchant_discount)}`} green />}
      {t.coupon_discount > 0 && <Row label="الكوبون" value={`- ${money(t.coupon_discount)}`} green />}
      {(t.points_discount ?? 0) > 0 && <Row label="خصم النقاط" value={`- ${money(t.points_discount)}`} green />}
      <Row label="رسوم التوصيل" value={t.shipping > 0 ? money(t.shipping) : 'مجاني'} />
      <div className="flex items-center justify-between border-t border-dashed border-slate-200 pt-3">
        <span className="font-bold">الإجمالي</span>
        <span className="text-2xl font-extrabold text-brand-700">{money(t.grand_total)}<PaidInYer value={t.grand_total} /></span>
      </div>
      {children}
    </div>
  );
}
function Row({ label, value, green }: { label: string; value: string; green?: boolean }) {
  return <div className="flex justify-between text-sm"><span className="text-ink-soft">{label}</span><span className={green ? 'font-semibold text-emerald-600' : 'font-semibold'}>{value}</span></div>;
}
