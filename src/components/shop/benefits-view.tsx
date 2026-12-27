'use client';
import { useMoney } from '@/hooks/use-settings';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Copy, Gift, TicketPercent, Tickets, Trophy } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { useQuery } from '@/hooks/use-query';
import { useSession } from '@/hooks/use-session';
import { formatDate, formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState, Modal, Skeleton } from '@/components/ui/misc';
import { Chip } from './store-directory';

type Base = { ends_at: string | null; ended: boolean };
type Coupon = Base & { code: string; type: string; value: number; max_discount: number | null; min_cart: number; per_user: number; store: { name: string; slug: string } | null };
type Pack = Base & { id: number; title: string; description: string | null; count: number; total: number; valid_days: number; new_users_only: boolean; done: boolean };
type GiftC = Base & { id: number; title: string; description: string | null; pick_count: number; min_orders: number; options: string[]; done: boolean };
type Raffle = Base & { id: number; title: string; description: string | null; prize: string; entry_cost: number; winners_count: number; starts_at: string; drawn_at: string | null; entries: number; winners: string[]; done: boolean };
type Center = { coupons: Coupon[]; packs: Pack[]; gifts: GiftC[]; raffles: Raffle[] };
type Kind = 'coupon' | 'pack' | 'gift' | 'raffle';
type Row = { key: string; kind: Kind; title: string; sub: string; ends_at: string | null; ended: boolean; done?: boolean; terms: string[]; coupon?: Coupon; winners?: string[] };

const KIND = { coupon: { l: 'كوبونات', i: TicketPercent, c: '#F26A0A' }, pack: { l: 'باقات', i: Tickets, c: '#079EA5' }, gift: { l: 'هدايا', i: Gift, c: '#DB2777' }, raffle: { l: 'مسابقات', i: Trophy, c: '#7C3AED' } } as const;
type Fmt = ReturnType<typeof useMoney>;
const amount = (c: Coupon, money: Fmt) => (c.type === 'percent' ? `خصم ${c.value}%` : `خصم ${money(c.value)}`);

function rows(d: Center, money: Fmt): Row[] {
  return [
    ...d.coupons.map((c): Row => ({ key: `c${c.code}`, kind: 'coupon', title: amount(c, money), sub: c.store ? `من ${c.store.name}` : 'من سوقي', ends_at: c.ends_at, ended: c.ended, coupon: c, terms: [
      c.max_discount && c.type === 'percent' ? `أقصى خصم ${money(c.max_discount)}` : '',
      c.min_cart > 0 ? `للطلبات من ${money(c.min_cart)} فأكثر` : 'بلا حد أدنى للطلب',
      c.store ? `على منتجات ${c.store.name} فقط` : 'على كل المنتجات في سوقي',
      `${c.per_user === 1 ? 'استخدام واحد' : `${formatNumber(c.per_user)} استخدامات`} لكل عميل`, 'كوبون واحد لكل طلب'].filter(Boolean) })),
    ...d.packs.map((p): Row => ({ key: `p${p.id}`, kind: 'pack', title: p.title, sub: `${formatNumber(p.count)} كوبونات بقيمة ${money(p.total)}`, ends_at: p.ends_at, ended: p.ended, done: p.done, terms: [
      p.description ?? '', p.new_users_only ? 'للعملاء الجدد فقط' : 'لكل العملاء', `الكوبونات صالحة ${formatNumber(p.valid_days)} يومًا من استلامها`, 'تُستلم مرة واحدة لكل حساب'].filter(Boolean) })),
    ...d.gifts.map((g): Row => ({ key: `g${g.id}`, kind: 'gift', title: g.title, sub: `اختر ${formatNumber(g.pick_count)} من ${formatNumber(g.options.length)}`, ends_at: g.ends_at, ended: g.ended, done: g.done, terms: [
      g.description ?? '', g.min_orders > 0 ? `شرط الاستحقاق: ${formatNumber(g.min_orders)} طلبات مكتملة على الأقل` : 'متاحة لكل العملاء', `الخيارات: ${g.options.join('، ')}`, 'للاستلام: افتح نقاطي ومكافآتي، اختر هديتك، ثم أكّد'].filter(Boolean) })),
    ...d.raffles.map((r): Row => ({ key: `r${r.id}`, kind: 'raffle', title: r.title, sub: `الجائزة: ${r.prize}`, ends_at: r.ends_at, ended: r.ended, done: r.done, winners: r.winners, terms: [
      r.description ?? '', `المشاركة من ${formatDate(r.starts_at)} حتى ${formatDate(r.ends_at!)}`, r.entry_cost > 0 ? `الاشتراك مقابل ${formatNumber(r.entry_cost)} نقطة` : 'الاشتراك مجاني لكل حساب مسجّل',
      `يُختار ${formatNumber(r.winners_count)} ${r.winners_count === 1 ? 'فائز' : 'فائزين'} بسحب عشوائي من المشاركين بعد انتهاء المدة`, 'تُعلن النتيجة هنا ويصل إشعار للفائز', `عدد المشاركين: ${formatNumber(r.entries)}`].filter(Boolean) })),
  ];
}
function left(ends: string | null) {
  if (!ends) return 'بلا تاريخ انتهاء';
  const h = (new Date(ends).getTime() - Date.now()) / 36e5;
  return h <= 0 ? `انتهى ${formatDate(ends)}` : h < 24 ? 'ينتهي اليوم' : h < 24 * 7 ? `ينتهي خلال ${formatNumber(Math.ceil(h / 24))} أيام` : `حتى ${formatDate(ends)}`;
}

export function BenefitsView() {
  const money = useMoney();
  const router = useRouter();
  const { user } = useSession();
  const [tab, setTab] = useState<'now' | 'ended'>('now');
  const [kind, setKind] = useState<Kind | null>(null);
  const [open, setOpen] = useState<Row | null>(null);
  const { data: raw, loading, error, reload } = useQuery(async () => {
    const { data, error } = await getSupabase().rpc('benefits_center');
    if (error) throw error;
    return data as Center;
  }, [user?.id], { key: `benefits:${user?.id ?? ''}`, ttl: 60_000 });
  const data = raw && rows(raw, money);

  if (loading && !data) return <div className="grid gap-3 sm:grid-cols-2"><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div>;
  if (!data) return <div className="tile p-8 text-center text-sm text-ink-soft"><p>{error}</p><Button className="mt-4" onClick={reload}>إعادة المحاولة</Button></div>;
  const inTab = data.filter((r) => r.ended === (tab === 'ended'));
  const list = inTab.filter((r) => !kind || r.kind === kind);
  const kinds = (Object.keys(KIND) as Kind[]).filter((k) => inTab.some((r) => r.kind === k));

  return (
    <div className="space-y-4">
      <div role="tablist" className="grid grid-cols-2 gap-1 rounded-2xl bg-mist p-1">
        {([['now', 'المتاحة الآن'], ['ended', 'المنتهية']] as const).map(([v, l]) => (
          <button key={v} role="tab" aria-selected={tab === v} onClick={() => { setTab(v); setKind(null); }} className={cn('h-11 rounded-xl text-sm font-semibold transition', tab === v ? 'bg-white text-ink shadow-soft' : 'text-ink-soft')}>
            {l} ({formatNumber(data.filter((r) => r.ended === (v === 'ended')).length)})
          </button>
        ))}
      </div>
      {kinds.length > 1 && (
        <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
          <Chip on={!kind} onClick={() => setKind(null)}>الكل</Chip>
          {kinds.map((k) => <Chip key={k} on={kind === k} onClick={() => setKind(kind === k ? null : k)}>{KIND[k].l}</Chip>)}
        </div>
      )}
      {!list.length ? <EmptyState icon={<Gift />} title={tab === 'now' ? 'لا توجد عروض متاحة الآن' : 'لا توجد عروض منتهية'} text={tab === 'now' ? 'فعّل الإشعارات لتصلك العروض فور نشرها.' : undefined} /> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((r) => {
            const K = KIND[r.kind];
            return (
              <button key={r.key} onClick={() => setOpen(r)} className={cn('tile flex items-center gap-3 p-4 text-right transition hover:border-brand-200', r.ended && 'opacity-70')}>
                <span className="tint grid h-14 w-14 shrink-0 place-items-center rounded-2xl" style={{ '--tint': `${K.c}1F`, color: K.c } as React.CSSProperties}><K.i className="h-6 w-6" /></span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate">{r.title}</b>
                  <span className="block truncate text-xs text-ink-soft">{r.sub}</span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink-muted">{r.ended ? <Badge tone="red">منتهٍ</Badge> : r.done ? <Badge tone="green">{r.kind === 'raffle' ? 'أنت مشترك' : 'استلمته'}</Badge> : null}{left(r.ends_at)}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.title ?? ''}>
        {open && (
          <div className="space-y-4">
            <p className="text-sm text-ink-soft">{open.sub} · {left(open.ends_at)}</p>
            {open.coupon && !open.ended && (
              <button onClick={() => navigator.clipboard.writeText(open.coupon!.code).then(() => toast.success('نُسخ الكود')).catch(() => toast.error('تعذّر النسخ، انسخ الكود يدويًا'))}
                className="flex w-full items-center justify-between rounded-2xl border-2 border-dashed border-brand-300 bg-brand-50 p-4"><b dir="ltr" className="select-all text-lg tracking-widest text-brand-700">{open.coupon.code}</b><Copy className="h-5 w-5 text-brand-600" /></button>
            )}
            {!!open.winners?.length && <p className="rounded-xl bg-violet-50 p-3 text-sm text-violet-900">الفائزون: {open.winners.join('، ')}</p>}
            <div><h4 className="mb-2 text-sm font-bold">الشروط</h4><ul className="list-disc space-y-1.5 pr-5 text-sm leading-6 text-ink-soft">{open.terms.map((t) => <li key={t}>{t}</li>)}</ul></div>
            {open.ended ? <p className="rounded-xl bg-red-50 p-3 text-center text-sm font-semibold text-red-700">انتهى هذا العرض ولا يمكن استخدامه</p>
              : <Button className="w-full" size="lg" onClick={() => router.push(open.coupon ? (open.coupon.store ? `/s/${open.coupon.store.slug}` : '/search') : '/account/rewards')}>{open.coupon ? 'تسوّق الآن' : open.done ? 'عرض في مكافآتي' : open.kind === 'raffle' ? 'اشترك الآن' : 'استلم الآن'}</Button>}
          </div>
        )}
      </Modal>
    </div>
  );
}
