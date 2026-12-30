'use client';
import { useEffect, useState } from 'react';
import { BadgePercent, CalendarClock, CircleDashed, Megaphone } from 'lucide-react';
import { getSupabase } from '@/lib/supabase/client';
import { useMerchant } from '@/hooks/use-merchant';
import { useQuery } from '@/hooks/use-query';
import { usePayLabel } from '@/hooks/use-settings';
import { formatDate, formatNumber, formatPrice, formatDays } from '@/lib/format';
import { REQUEST_STATUS } from '@/lib/status';
import { PageHeader } from '@/components/dashboard/shell';
import { PayRequest, type PayFor } from '@/components/dashboard/pay-request';
import { StatCard, Table, Td } from '@/components/dashboard/widgets';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/misc';

type Data = {
  commission: number; commission_base: string;
  current: { name: string; price: number; period_days: number; starts_at: string; ends_at: string; paid_until: string; ads_included: number; ads_used: number; contract_note: string | null } | null;
  plans: { id: number; name: string; price: number; days: number; commission: number | null; max_products: number | null; story: boolean; ads: number; features: string[]; custom: boolean; note: string | null }[];
  story: { price: number; ends_at: string | null };
  requests: { id: string; kind: string; title: string; amount: number; channel: string; ref: string; status: string; note: string | null; at: string }[];
};

export default function MerchantSubscription() {
  const { store, can } = useMerchant();
  const payLabel = usePayLabel();
  const [pay, setPay] = useState<PayFor | null>(null);
  const { data: d, loading, error, reload } = useQuery(async () => {
    if (!store) return null;
    const { data, error } = await getSupabase().rpc('merchant_subscription', { p_store: store.id });
    if (error) throw error;
    return data as Data;
  }, [store?.id]);
  // قادم من صفحة فتح المتجر بباقة اختارها: نفتح الدفع مباشرة، مرة واحدة
  useEffect(() => {
    const p = d?.plans.find((x) => String(x.id) === new URLSearchParams(location.search).get('plan'));
    if (!p) return;
    history.replaceState(history.state, '', location.pathname);
    if (p.price > 0 && !d!.requests.some((r) => r.kind === 'plan' && r.status === 'submitted')) setPay({ kind: 'plan', plan: p.id, amount: p.price, title: `اشتراك ${p.name}` });
  }, [d]);
  if (!can('finance')) return <p className="card p-6 text-ink-soft">يدير الاشتراك من لديه صلاحية المالية في المتجر.</p>;
  if (loading && !d) return <Skeleton className="h-96" />;
  if (!d) return <p className="card p-6 text-red-600">{error}</p>;
  const waiting = (k: string) => d.requests.some((r) => r.kind === k && r.status === 'submitted');
  return (
    <div className="space-y-6">
      <PageHeader title="الاشتراك والعمولة" subtitle="حوّل قيمة الباقة ثم أرسل رقم المرجع. تتفعّل بعد اعتماد إدارة سوقي." />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="عمولة سوقي على مبيعاتك" value={`${d.commission}%`} hint={d.commission_base === 'original' ? 'على السعر الأصلي قبل أي خصم' : 'على سعر البيع قبل كود الخصم'} icon={<BadgePercent />} />
        <StatCard index={1} label="باقتك الحالية" value={d.current?.name ?? 'بلا باقة'} hint={d.current ? `تنتهي ${formatDate(d.current.paid_until)}` : 'البيع بالعمولة فقط'} icon={<CalendarClock />} color="#7C3AED" />
        <StatCard index={2} label="إعلانات الباقة" value={d.current ? `${d.current.ads_used} من ${d.current.ads_included}` : '0'} hint={d.current && d.current.ads_included > 0 ? `متبقٍ ${Math.max(0, d.current.ads_included - d.current.ads_used)}، كل إعلان 7 أيام` : 'لا توجد إعلانات مضمنة'} icon={<Megaphone />} color="#FF7916" />
      </div>
      <section>
        <h2 className="mb-3 text-lg font-bold">الباقات</h2>
        {!d.plans.length ? <p className="card p-6 text-sm text-ink-soft">لا توجد باقات معروضة الآن. تعمل بنظام العمولة فقط.</p> : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {d.plans.map((p) => (
              <div key={p.id} className={`card flex flex-col p-5 ${p.custom ? 'ring-2 ring-brand-500' : ''}`}>
                <div className="flex items-center justify-between gap-2"><h3 className="font-bold">{p.name}</h3>{p.custom && <Badge tone="teal">خاص بمتجرك</Badge>}</div>
                <p className="mt-1 text-2xl font-extrabold">{formatPrice(p.price)} <span className="text-xs font-normal text-ink-muted">لمدة {formatDays(p.days)}</span></p>
                <ul className="my-3 flex-1 list-disc space-y-1 pr-5 text-sm text-ink-soft">
                  {p.commission != null && <li>عمولة {p.commission}%</li>}{p.ads > 0 && <li>{formatNumber(p.ads)} إعلانات في الواجهة، كل إعلان 7 أيام</li>}{p.story && <li>الاستوري طوال المدة</li>}{p.max_products && <li>حتى {formatNumber(p.max_products)} منتج</li>}
                  {p.features?.map((f) => <li key={f}>{f}</li>)}{p.note && <li>{p.note}</li>}
                </ul>
                {p.price > 0 && <Button disabled={waiting('plan')} onClick={() => setPay({ kind: 'plan', plan: p.id, amount: p.price, title: `اشتراك ${p.name}` })}>{waiting('plan') ? 'لديك طلب قيد المراجعة' : d.current ? 'تجديد' : 'اشترك'}</Button>}
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="card flex flex-wrap items-center gap-4 p-5">
        <CircleDashed className="h-8 w-8 text-accent-500" />
        <div className="min-w-0 flex-1"><h2 className="font-bold">اشتراك الاستوري</h2><p className="text-sm text-ink-soft">{d.story.ends_at ? `ساري حتى ${formatDate(d.story.ends_at)}` : 'غير مفعّل'}{d.story.price > 0 ? ` · ${formatPrice(d.story.price)} لمدة 30 يومًا` : ' · لم يُحدَّد سعره بعد'}</p></div>
        {d.story.price > 0 && <Button disabled={waiting('story')} onClick={() => setPay({ kind: 'story', amount: d.story.price, title: 'اشتراك الاستوري — 30 يومًا' })}>{waiting('story') ? 'قيد المراجعة' : d.story.ends_at ? 'تمديد شهر' : 'تفعيل'}</Button>}
      </section>
      <section>
        <h2 className="mb-3 text-lg font-bold">طلبات الدفع</h2>
        <Table head={['الطلب', 'المبلغ', 'التحويل', 'التاريخ', 'الحالة']} empty={!d.requests.length}>
          {d.requests.map((r) => <tr key={r.id}><Td className="font-semibold">{r.title}</Td><Td>{formatPrice(r.amount)}</Td><Td className="text-xs">{payLabel(r.channel)}<span className="block" dir="ltr">{r.ref}</span></Td><Td className="text-xs">{formatDate(r.at)}</Td><Td><StatusBadge map={REQUEST_STATUS} value={r.status} />{r.note && <span className="block text-xs text-ink-muted">{r.note}</span>}</Td></tr>)}
        </Table>
      </section>
      {store && <PayRequest store={store.id} pay={pay} onClose={() => setPay(null)} onDone={reload} />}
    </div>
  );
}
