'use client';
import { useEffect, useMemo, useState } from 'react';
import { SearchX } from 'lucide-react';
import type { SearchResult } from '@/lib/types';
import { ProductGrid } from './product-grid';
import { ProductCardSkeleton } from './product-card';
import { Filters } from './filters';
import { Pagination } from './pagination';
import { useUrlParams } from './url-params';
import { EmptyState } from '@/components/ui/misc';
import { cached, peek } from '@/lib/client-cache';
import { searchProducts } from '@/lib/api/catalog';
import { getSupabase } from '@/lib/supabase/client';
import { readParams, PER_PAGE } from '@/lib/search-params';

const TTL = 60_000;

/**
 * نتائج الكتالوج: الصفحة الأولى جاهزة من الخادم، والتصفية والفرز والتنقل بين الصفحات تتم في المتصفح مباشرة.
 */
export function CatalogResults({ initial, category, storeSlug, titled }: {
  initial: SearchResult; category?: string; storeSlug?: string;
  /** صفحة البحث: تعرض عنوانًا فيه كلمة البحث */
  titled?: boolean;
}) {
  const { qs, reader, update } = useUrlParams();
  const p = useMemo(() => readParams(Object.fromEntries(new URLSearchParams(qs))), [qs]);
  const plain = !p.q && !p.sort && !p.min && !p.max && !p.inStock && p.page === 1;
  const key = plain ? null : `search:${category ?? ''}:${storeSlug ?? ''}:${JSON.stringify([p.q, p.sort, p.min, p.max, p.inStock, p.page])}`;
  const [got, setGot] = useState<{ key: string; result?: SearchResult; failed?: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!key) return;
    const hit = peek<SearchResult>(key);
    if (hit && hit.age < TTL) { setGot({ key, result: hit.v }); return; }
    let alive = true;
    const sb = getSupabase();
    cached(key, TTL, async () => {
      const r = await searchProducts(sb, { q: p.q, sort: p.sort, min: p.min, max: p.max, inStock: p.inStock, category, store: storeSlug, limit: PER_PAGE, offset: (p.page - 1) * PER_PAGE });
      // تُسجَّل كلمات بحث المسجّلين فقط (الدالة لا تقبل الزوار)
      if (titled && p.q && p.page === 1) sb.auth.getSession().then(({ data }) => { if (data.session) sb.rpc('log_search', { p_q: p.q, p_results: r.total }).then(() => {}); });
      return r;
    }).then((result) => { if (alive) setGot({ key, result }); }).catch(() => { if (alive) setGot({ key, failed: true }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);

  const result = plain ? initial : got?.key === key ? got?.result : undefined;
  const failed = !plain && got?.key === key && got?.failed;

  return (
    <>
      {reader}
      {titled && (
        <h1 className="mb-6 text-2xl font-extrabold md:text-3xl">
          {p.q ? <>نتائج البحث عن <span className="text-gradient">«{p.q}»</span></> : 'كل المنتجات'}
        </h1>
      )}
      <Filters total={result?.total} params={p.raw} onChange={(patch) => update({ ...patch, page: null })} />
      {failed ? (
        <div className="py-12 text-center">
          <p className="text-sm text-ink-soft">تعذّر تحميل النتائج. تحقّق من اتصالك بالإنترنت.</p>
          <button onClick={() => { setGot(null); setAttempt((n) => n + 1); }} className="mt-4 rounded-2xl bg-brand-500 px-6 py-3 text-sm font-semibold text-white">إعادة المحاولة</button>
        </div>
      ) : !result ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5" aria-busy="true">
          {Array.from({ length: 8 }, (_, i) => <ProductCardSkeleton key={i} />)}
        </div>
      ) : result.items.length ? (
        <>
          <ProductGrid items={result.items} priorityCount={2} storeSlug={storeSlug} />
          <Pagination total={result.total} page={p.page} perPage={PER_PAGE} onPage={(n) => update({ page: n > 1 ? String(n) : null }, true)} />
        </>
      ) : (
        <EmptyState icon={<SearchX />} title="لا توجد نتائج" text="جرّب كلمات أخرى أو أزل بعض عوامل التصفية." />
      )}
    </>
  );
}
