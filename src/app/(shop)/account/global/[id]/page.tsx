'use client';
import { use, useState } from 'react';
import { Clock, ExternalLink, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { useQuery } from '@/hooks/use-query';
import { usePayLabel, usePublicSettings, useMoney, Money } from '@/hooks/use-settings';
import { formatDate, formatNumber, formatPrice } from '@/lib/format';
import { GLOBAL_STATUS } from '@/lib/status';
import { paymentWhatsAppLink, supportWhatsAppLink } from '@/lib/whatsapp';
import { pretty, type GlobalOrder } from '@/lib/global-orders';
import { cn, errorMessage } from '@/lib/utils';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/misc';

export default function GlobalOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const money = useMoney();
  const { id } = use(params);
  const sb = getSupabase();
  const { settings } = usePublicSettings();
  const payLabel = usePayLabel();
  const [channel, setChannel] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const { data: o, loading, reload } = useQuery(async () => {
    const { data, error } = await sb.rpc('global_my_orders', { p_order: id });
    if (error) throw error;
    return ((data as GlobalOrder[])[0]) ?? null;
  }, [id]);
  if (loading && !o) return <Skeleton className="h-96" />;
  if (!o) return <p className="tile p-6">الطلب غير موجود</p>;
  const methods = settings.payment_methods.filter((m) => m.enabled && m.key !== 'cod');
  const method = settings.payment_all.find((m) => m.key === (o.payment_channel ?? channel));
  const wa = o.status === 'awaiting_payment' && o.total ? paymentWhatsAppLink({ number: settings.whatsapp_number, orderNo: o.order_no, total: o.total, channel: payLabel(o.payment_channel!), account: method?.account }) : null;

  async function call(k: string, fn: string, args: Record<string, unknown>, ok: string) {
    setBusy(k);
    const { error } = await sb.rpc(fn, args);
    setBusy(null);
    if (error) toast.error(errorMessage(error)); else toast.success(ok);
    reload();
  }
  const cost: [string, number | null][] = [['المنتجات', o.foreign_total && o.fx_rate ? o.foreign_total * o.fx_rate : null], ['الشحن والتوصيل', o.shipping_fee], ['رسوم الخدمة', o.service_fee], ['رسوم أخرى', o.other_fee]];
  const canCancel = ['submitted', 'quoted', 'awaiting_payment', 'paid'].includes(o.status);

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center gap-3 p-5">
        <div className="min-w-0 flex-1"><h1 className="text-xl font-bold" dir="auto">{o.store.name}</h1><p className="mt-1 text-sm text-ink-muted"><span dir="ltr">{o.order_no}</span> · {formatDate(o.created_at)}</p></div>
        <StatusBadge map={GLOBAL_STATUS} value={o.status} />
      </div>
      {o.closed_reason && <p className="rounded-2xl bg-red-50 p-4 text-sm text-red-700">السبب: {o.closed_reason}{o.paid_at && <span className="mt-1 block">{o.refunded_at ? `أُعيد المبلغ في ${formatDate(o.refunded_at)}` : 'سيُعاد المبلغ المدفوع إليك.'}</span>}</p>}
      {o.total && (
        <section className="card space-y-3 p-5">
          <h2 className="font-bold">السعر النهائي</h2>
          <div className="space-y-1.5 text-sm">
            {cost.filter(([, v]) => v).map(([l, v]) => <div key={l} className="flex justify-between"><span className="text-ink-soft">{l}</span><b>{money(v!)}</b></div>)}
            <div className="flex justify-between border-t border-slate-100 pt-2 text-base"><span className="font-bold">الإجمالي</span><b className="text-brand-700"><Money value={o.total} showBase /></b></div>
          </div>
          <p className="text-xs text-ink-muted"><span dir="ltr">{o.foreign_total} {o.fx_currency}</span> بسعر صرف {formatNumber(o.fx_rate!)} ر.ي، والسعر ثابت بعد موافقتك.</p>
          <p className="flex items-center gap-2 text-sm"><Clock className="h-4 w-4 text-brand-600" /> المدة التقديرية {formatNumber(o.eta_min_days!)}–{formatNumber(o.eta_max_days!)} يومًا بعد الدفع</p>
          {o.quote_note && <p className="rounded-xl bg-mist p-3 text-sm leading-6">{o.quote_note}</p>}
          {o.status === 'quoted' && (o.quote_expired ? (
            <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">انتهت مدة هذا السعر.
              {supportWhatsAppLink(settings.whatsapp_number, `أرغب بتحديث سعر الطلب ${o.order_no}`) && <a className="mr-1 font-bold underline" target="_blank" rel="noopener noreferrer" href={supportWhatsAppLink(settings.whatsapp_number, `أرغب بتحديث سعر الطلب ${o.order_no}`)!}>اطلب سعرًا محدّثًا</a>}</div>
          ) : (
            <div className="space-y-2">
              <p className="text-sm font-semibold">اختر طريقة الدفع</p>
              <div className="grid grid-cols-2 gap-2">{methods.map((m) => <button key={m.key} aria-pressed={channel === m.key} onClick={() => setChannel(m.key)} className={cn('h-12 rounded-xl text-sm font-semibold ring-2', channel === m.key ? 'bg-brand-50 text-brand-700 ring-brand-500' : 'bg-white ring-slate-200')}>{m.label}</button>)}</div>
              <Button className="w-full" size="lg" variant="accent" disabled={!channel} loading={busy === 'ok'} onClick={() => call('ok', 'global_accept', { p_order: o.id, p_total: o.total, p_channel: channel }, 'تمت الموافقة. أكمل التحويل الآن')}>أوافق على {money(o.total!)}</Button>
              <p className="text-center text-xs text-ink-muted">السعر صالح حتى {formatDate(o.quote_expires_at!)}</p>
            </div>
          ))}
          {o.status === 'awaiting_payment' && (
            <div className="rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-900">حوّل {formatPrice(o.total)} عبر {payLabel(o.payment_channel!)}{method?.account && <> إلى <b dir="ltr">{method.account}</b></>} ثم أرسل الإشعار. نبدأ الشراء بعد تأكيد الدفع.
              {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="mt-2 flex h-11 items-center justify-center gap-2 rounded-xl bg-[#25D366] font-bold text-white"><MessageCircle className="h-4 w-4" /> إرسال إثبات الدفع</a>}</div>
          )}
          {o.tracking && <p className="text-sm">رقم التتبع: <b dir="ltr" className="select-all">{o.tracking}</b></p>}
        </section>
      )}
      <section className="card p-5">
        <h2 className="mb-3 font-bold">المنتجات</h2>
        <ul className="space-y-2">{o.items.map((x, i) => (
          <li key={i} className="flex items-center gap-3 rounded-xl bg-mist p-3 text-sm"><span className="font-bold">{formatNumber(x.qty)}×</span>
            <span className="min-w-0 flex-1"><a href={x.url} target="_blank" rel="noopener noreferrer nofollow" dir="ltr" className="block truncate text-right text-brand-700 underline">{pretty(x.url)}</a>{x.details && <span className="text-xs text-ink-soft">{x.details}</span>}</span><ExternalLink className="h-4 w-4 shrink-0 text-ink-muted" /></li>
        ))}</ul>
      </section>
      <section className="card p-5">
        <h2 className="mb-3 font-bold">تحديثات الطلب</h2>
        <ol className="space-y-3">{[...o.events].reverse().map((e, i) => (
          <li key={i} className="flex gap-3 text-sm"><span className={cn('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', i === 0 ? 'bg-brand-500' : 'bg-slate-300')} /><span><b>{GLOBAL_STATUS[e.status]?.label ?? e.status}</b>{e.note && <span className="block text-ink-soft">{e.note}</span>}<span className="block text-xs text-ink-muted">{formatDate(e.at)}</span></span></li>
        ))}</ol>
      </section>
      {canCancel && <Button variant="ghost" className="w-full text-red-600" loading={busy === 'x'} onClick={() => { if (confirm(o.paid_at ? 'إلغاء الطلب وإعادة المبلغ المدفوع؟' : 'إلغاء هذا الطلب؟')) call('x', 'global_cancel', { p_order: o.id }, 'أُلغي الطلب'); }}>إلغاء الطلب</Button>}
    </div>
  );
}
