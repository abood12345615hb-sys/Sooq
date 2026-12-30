'use client';
import { useEffect } from 'react';
import { BadgePercent, Check } from 'lucide-react';
import { getSupabase } from '@/lib/supabase/client';
import { useQuery } from '@/hooks/use-query';
import { formatDays, formatNumber, formatPrice } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/misc';

export type SellerOptions = { commission: boolean; rate: number; plans: { id: number; name: string; price: number; days: number; commission: number; max_products: number | null; story: boolean; ads: number; features: string[] }[] };

/** بطاقات العمولة والباقات كما تحددها الإدارة. القيمة: commission أو رقم الباقة */
export function SellerPlans({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { data: o, error, reload } = useQuery(async () => {
    const { data, error } = await getSupabase().rpc('seller_options');
    if (error) throw error;
    return data as SellerOptions;
  });
  const valid = !!o && (value === 'commission' ? o.commission : o.plans.some((p) => String(p.id) === value));
  // خيار واحد فقط، أو رابط قديم لباقة أُوقفت: نختار المتاح تلقائيًا
  useEffect(() => { if (o && !valid) onChange(o.commission ? 'commission' : String(o.plans[0].id)); }, [o, valid, onChange]);
  if (error) return <p className="rounded-xl bg-red-50 p-3 text-sm text-red-600">{error} <button type="button" onClick={reload} className="font-bold underline">إعادة المحاولة</button></p>;
  if (!o) return <Skeleton className="h-36" />;
  const card = (id: string, title: string, price: React.ReactNode, lines: string[], icon?: React.ReactNode) => (
    <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)} className={cn('w-full rounded-2xl p-4 text-right ring-2 transition active:scale-[.99]', value === id ? 'bg-brand-50 ring-brand-500' : 'bg-white ring-slate-200 hover:ring-brand-300')}>
      <span className="flex items-center gap-3">
        <span className={cn('grid h-6 w-6 shrink-0 place-items-center rounded-full ring-2', value === id ? 'bg-brand-500 text-white ring-brand-500' : 'text-transparent ring-slate-300')}><Check className="h-4 w-4" /></span>
        <b className="flex-1">{icon}{title}</b><span className="text-left">{price}</span>
      </span>
      <span className="mt-2 block space-y-0.5 pr-9 text-sm leading-6 text-ink-soft">{lines.map((l) => <span key={l} className="block">{l}</span>)}</span>
    </button>
  );
  return (
    <div role="radiogroup" aria-label="نظام المتجر" className="space-y-3">
      {o.commission && card('commission', 'بالعمولة', <b className="text-lg">{o.rate}%</b>, ['بلا اشتراك شهري. تُحسب العمولة على الطلبات المكتملة فقط'], <BadgePercent className="ml-1.5 inline h-5 w-5 text-brand-600" />)}
      {o.plans.map((p) => card(String(p.id), p.name, <><b className="text-lg">{p.price > 0 ? formatPrice(p.price) : 'مجانية'}</b><span className="block text-xs text-ink-muted">لمدة {formatDays(p.days)}</span></>, [
        `عمولة ${p.commission}%${p.max_products ? ` · حتى ${formatNumber(p.max_products)} منتج` : ''}`, ...(p.ads > 0 ? [`${formatNumber(p.ads)} إعلانات مضمنة`] : []), ...(p.story ? ['استوري المتجر'] : []), ...(p.features ?? []),
      ]))}
    </div>
  );
}
