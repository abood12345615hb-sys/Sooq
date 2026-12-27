'use client';
import { useMoney } from '@/hooks/use-settings';
import { useEffect, useState } from 'react';
import { Flame, Search, TrendingUp } from 'lucide-react';
import { formatNumber } from '@/lib/format';
import { cached, peek } from '@/lib/client-cache';
import { getSupabase } from '@/lib/supabase/client';
import { loadTrending, type TrendingData, type TrendingItem } from '@/lib/api/trending';
import { ProductImage } from '@/components/shop/product-image';
import { ProductCard, ProductCardSkeleton } from '@/components/shop/product-card';
import { useUrlParams } from '@/components/shop/url-params';
import { FastLink as Link } from '@/components/ui/fast-link';
import { cn } from '@/lib/utils';

const PERIODS = [{ d: 1, l: 'اليوم' }, { d: 7, l: 'هذا الأسبوع' }, { d: 30, l: 'هذا الشهر' }];
const TTL = 5 * 60_000;

/** الأسبوع جاهز من الخادم؛ بقية الفترات والأقسام تُجلب عند اختيارها وتُحفظ دقائق */
export function TrendingView({ initial }: { initial: TrendingData }) {
  const money = useMoney();
  const { qs, reader, update } = useUrlParams();
  const sp = new URLSearchParams(qs);
  const days = [1, 7, 30].includes(Number(sp.get('d'))) ? Number(sp.get('d')) : 7;
  const rawCat = sp.get('cat');
  const cat = rawCat && /^[a-z0-9-]{1,60}$/.test(rawCat) ? rawCat : null;
  const base = days === 7 && !cat;
  const key = `trending:${days}:${cat ?? ''}`;
  const [got, setGot] = useState<{ key: string; data: TrendingData } | null>(null);

  useEffect(() => {
    if (base) return;
    const hit = peek<TrendingData>(key);
    if (hit && hit.age < TTL) { setGot({ key, data: hit.v }); return; }
    let alive = true;
    cached(key, TTL, () => loadTrending(getSupabase(), days, cat))
      .then((data) => { if (alive) setGot({ key, data }); })
      .catch(() => { if (alive) setGot({ key, data: { products: [], searches: [], categories: [] } }); });
    return () => { alive = false; };
  }, [base, key, days, cat]);

  const current = base ? initial : got?.key === key ? got.data : null;
  const data = current ?? { products: [], searches: [], categories: [] };
  // شريط الأقسام يبقى ظاهرًا أثناء التحميل
  const categories = data.categories.length ? data.categories : initial.categories;
  const pick = (q: { d?: number; cat?: string | null }) => update({
    ...(q.d !== undefined && { d: q.d === 7 ? null : String(q.d) }),
    ...(q.cat !== undefined && { cat: q.cat }),
  });
  const top = data.products.slice(0, 3);
  const rest = data.products.slice(3);

  return (
    <div className="container space-y-6 pb-12 pt-4 md:space-y-8 md:pt-6">
      {reader}
      <section className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-accent-500 via-[#FF5A3C] to-[#E11D48] p-6 text-white shadow-lift md:p-8">
        <Flame className="absolute -bottom-6 -left-6 h-40 w-40 opacity-15" />
        <p className="flex items-center gap-2 text-sm font-semibold text-white/85"><TrendingUp className="h-4 w-4" /> يتحدّث عنه الجميع</p>
        <h1 className="mt-1 text-3xl font-extrabold md:text-4xl">الترندات 🔥</h1>
        <p className="mt-1 max-w-md text-sm text-white/85">المنتجات الأكثر مشاهدة وإضافة للسلة وشراءً على سوقي، تتحدث تلقائيًا كل بضع دقائق.</p>
        <div className="mt-5 flex w-fit gap-1 rounded-2xl bg-snow/15 p-1">
          {PERIODS.map((p) => (
            <button key={p.d} onClick={() => pick({ d: p.d })} aria-pressed={days === p.d} className={cn('rounded-xl px-4 py-2 text-sm font-semibold transition', days === p.d ? 'bg-snow text-[#C24F00]' : 'text-white hover:bg-snow/10')}>{p.l}</button>
          ))}
        </div>
      </section>

      {categories.length > 0 && (
        <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4">
          <button onClick={() => pick({ cat: null })} className={cn('shrink-0 rounded-full px-4 py-2 text-sm font-semibold ring-1', !cat ? 'bg-ink text-white ring-ink' : 'bg-white ring-line')}>الكل</button>
          {categories.map((c) => (
            <button key={c.slug} onClick={() => pick({ cat: c.slug })} className={cn('shrink-0 rounded-full px-4 py-2 text-sm font-semibold ring-1', cat === c.slug ? 'bg-ink text-white ring-ink' : 'bg-white ring-line')}>{c.name}</button>
          ))}
        </div>
      )}

      {top.length > 0 && (
        <section className="grid gap-3 md:grid-cols-3">
          {top.map((p) => (
            <Link key={p.id} href={`/p/${p.slug}`} className="group relative flex items-center gap-4 overflow-hidden rounded-[24px] border border-line bg-white p-3 transition hover:shadow-lift md:flex-col md:items-stretch md:p-4">
              <span className={cn('absolute right-3 top-3 z-10 grid h-9 w-9 place-items-center rounded-full text-sm font-black text-white shadow',
                p.rank === 1 ? 'bg-gradient-to-br from-amber-300 to-amber-500' : p.rank === 2 ? 'bg-gradient-to-br from-slate-300 to-slate-500' : 'bg-gradient-to-br from-orange-300 to-orange-600')}>{p.rank}</span>
              <div className="relative aspect-square w-28 shrink-0 overflow-hidden rounded-2xl bg-mist md:w-full">
                <ProductImage src={p.image} alt={p.name} sizes="(max-width:768px) 112px, 33vw" className="transition-transform duration-500 group-hover:scale-105" />
              </div>
              <div className="min-w-0 flex-1">
                <Badge p={p} />
                <p className="mt-1 line-clamp-2 font-semibold">{p.name}</p>
                <p className="mt-1 text-lg font-extrabold">{money(p.price)}{p.original_price && <span className="mr-2 text-xs font-normal text-ink-muted line-through">{money(p.original_price)}</span>}</p>
                {(p.views > 0 || p.sold > 0) && <p className="text-[11px] text-ink-muted">{p.views ? `${formatNumber(p.views)} مشاهدة` : ''}{p.sold ? ` · ${formatNumber(p.sold)} طلب` : ''}</p>}
              </div>
            </Link>
          ))}
        </section>
      )}

      {data.searches.length > 0 && (
        <section>
          <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold"><Search className="h-5 w-5 text-brand-500" /> الأكثر بحثًا</h2>
          <div className="flex flex-wrap gap-2">
            {data.searches.map((s, i) => (
              <Link key={s.q} href={`/search?q=${encodeURIComponent(s.q)}`} className="flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-sm ring-1 ring-line hover:ring-brand-300">
                <span className="text-xs font-bold text-accent-500">#{i + 1}</span>{s.q}
              </Link>
            ))}
          </div>
        </section>
      )}

      {rest.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold md:text-xl">قائمة الترند</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5">
            {rest.map((p) => (
              <div key={p.id} className="relative">
                <span className="absolute left-2 top-2 z-10 rounded-full bg-ink/85 px-2 py-0.5 text-[11px] font-bold text-white">#{p.rank}</span>
                <ProductCard p={p} />
              </div>
            ))}
          </div>
        </section>
      )}

      {!current && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5" aria-busy="true">
          {Array.from({ length: 6 }, (_, i) => <ProductCardSkeleton key={i} />)}
        </div>
      )}
      {current && !data.products.length && <p className="py-16 text-center text-ink-muted">لا توجد ترندات في هذه الفترة بعد.</p>}
    </div>
  );
}

function Badge({ p }: { p: TrendingItem }) {
  if (p.is_new && p.views > 0) return <span className="inline-flex rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-700">✨ صاعد جديد</span>;
  if (p.growth && p.growth > 0) return <span className="inline-flex rounded-full bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-orange-700" dir="ltr">🔥 +{p.growth}%</span>;
  return <span className="inline-flex rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-700">الأكثر رواجًا</span>;
}
