'use client';
import { useEffect, useState } from 'react';
import { Coins, Star, Truck } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { useQuery } from '@/hooks/use-query';
import { formatDate, formatNumber } from '@/lib/format';
import { cn, errorMessage } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Modal, Skeleton } from '@/components/ui/misc';
import { Textarea } from '@/components/ui/field';

type Item = { id: string; name: string; variant: string | null; image: string | null; points: number; available_at: string | null };
type Info = { items: Item[]; delivery: { points: number } | null };
type Result = { reviews: number; points: number; pending: number; delivery_points: number; available_at: string | null };
type Draft = Record<string, { rating: number; comment: string }>;

export function Stars({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <div className="flex gap-1" dir="ltr" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((i) => (
        <button key={i} type="button" role="radio" aria-checked={i === value} aria-label={`${i} من 5`} onClick={() => onChange(i)} className="grid h-10 w-10 place-items-center">
          <Star className={cn('h-7 w-7', i <= value ? 'fill-amber-400 text-amber-400' : 'text-slate-300')} />
        </button>
      ))}
    </div>
  );
}

/** زر «قيّم منتجاتك واستلم نقاطك» وصفحة واحدة لتقييم كل منتجات الطلب. النقاط يحسبها الخادم وحده */
export function OrderReview({ orderId, onDone }: { orderId: string; onDone: () => void }) {
  const sb = getSupabase();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Result | null>(null);
  const { data, loading, reload } = useQuery(async () => {
    const { data, error } = await sb.rpc('order_review_info', { p_order: orderId });
    if (error) throw error;
    return data as Info;
  }, [orderId]);
  // رابط الإشعار «قيّم طلبك» يفتح النافذة مباشرة
  useEffect(() => { if (data?.items.length && location.hash === '#review') setOpen(true); }, [data]);

  if (loading && !data) return <Skeleton className="h-20" />;
  const items = data?.items ?? [];
  if (!items.length && !data?.delivery && !done) return null;
  const total = items.reduce((n, i) => n + i.points, 0) + (data?.delivery?.points ?? 0);
  const rated = Object.values(draft).filter((d) => d.rating > 0).length;
  const set = (k: string, p: Partial<{ rating: number; comment: string }>) => setDraft((d) => ({ ...d, [k]: { ...(d[k] ?? { rating: 0, comment: '' }), ...p } }));

  async function submit() {
    setBusy(true);
    const reviews = items.filter((i) => draft[i.id]?.rating).map((i) => ({ item: i.id, rating: draft[i.id].rating, comment: draft[i.id].comment }));
    const { data: r, error } = await sb.rpc('submit_order_reviews', { p_order: orderId, p_reviews: reviews, p_delivery: draft.delivery?.rating ? draft.delivery : null });
    setBusy(false);
    if (error) return toast.error(errorMessage(error));
    setDone(r as Result); setDraft({}); reload(); onDone();
  }
  const close = () => { setOpen(false); setDone(null); };

  return (
    <>
      {(items.length > 0 || data?.delivery) && (
        <button onClick={() => setOpen(true)} className="flex w-full items-center gap-3 rounded-2xl bg-amber-50 p-4 text-right ring-1 ring-amber-200 transition hover:bg-amber-100">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-amber-400 text-amber-950"><Star className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1">
            <b className="block text-amber-900">{total > 0 ? 'قيّم منتجاتك واستلم نقاطك' : 'قيّم منتجاتك'}</b>
            <span className="text-xs text-amber-900">{total > 0 ? `حتى ${formatNumber(total)} نقطة على ${formatNumber(items.length)} من منتجات هذا الطلب` : 'رأيك يساعد غيرك على الاختيار'}</span>
          </span>
        </button>
      )}
      <Modal open={open} onClose={close} title={done ? 'شكرًا لك' : 'قيّم منتجات طلبك'} wide>
        {done ? (
          <div className="space-y-4 text-center">
            <Coins className="mx-auto h-12 w-12 text-amber-500" />
            {done.points + done.delivery_points > 0 ? (
              <>
                <p className="text-lg font-bold">{done.pending > 0 ? `لك ${formatNumber(done.points + done.delivery_points)} نقطة` : `حصلت على ${formatNumber(done.points + done.delivery_points)} نقطة`}</p>
                {done.pending > 0 && done.available_at && <p className="text-sm text-ink-soft">{formatNumber(done.pending)} نقطة تُضاف إلى رصيدك بعد انتهاء مهلة الإرجاع في {formatDate(done.available_at)}.</p>}
              </>
            ) : <p className="font-bold">وصلنا تقييمك</p>}
            <Button className="w-full" onClick={close}>تم</Button>
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((i) => (
              <div key={i.id} className="rounded-2xl p-3 ring-1 ring-slate-200">
                <div className="flex items-center gap-3">
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {i.image && <img src={i.image} alt="" className="h-full w-full object-cover" />}
                  </div>
                  <div className="min-w-0 flex-1"><p className="line-clamp-2 text-sm font-semibold">{i.name}</p>{i.variant && <p className="text-xs text-ink-muted">{i.variant}</p>}</div>
                  {i.points > 0 && <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900">+{formatNumber(i.points)} نقطة</span>}
                </div>
                <div className="mt-2"><Stars value={draft[i.id]?.rating ?? 0} onChange={(n) => set(i.id, { rating: n })} label={`تقييم ${i.name}`} /></div>
                {!!draft[i.id]?.rating && <Textarea className="mt-2" placeholder="اكتب رأيك (اختياري)" maxLength={1000} value={draft[i.id].comment} onChange={(e) => set(i.id, { comment: e.target.value })} />}
              </div>
            ))}
            {data?.delivery && (
              <div className="rounded-2xl p-3 ring-1 ring-slate-200">
                <p className="flex items-center gap-2 text-sm font-semibold"><Truck className="h-5 w-5 text-brand-600" /> كيف كان التوصيل؟
                  {data.delivery.points > 0 && <span className="mr-auto rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900">+{formatNumber(data.delivery.points)} نقطة</span>}</p>
                <Stars value={draft.delivery?.rating ?? 0} onChange={(n) => set('delivery', { rating: n })} label="تقييم التوصيل" />
              </div>
            )}
            <Button className="w-full" size="lg" loading={busy} disabled={!rated} onClick={submit}>{rated ? 'إرسال التقييم' : 'اختر النجوم أولًا'}</Button>
          </div>
        )}
      </Modal>
    </>
  );
}
