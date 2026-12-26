'use client';
import { useEffect, useState } from 'react';
import { LayoutGrid, Store } from 'lucide-react';
import type { Category, ProductCardData, SearchResult, StoreDirectoryData } from '@/lib/types';
import { getSupabase } from '@/lib/supabase/client';
import { cached } from '@/lib/client-cache';
import { searchProducts } from '@/lib/api/catalog';
import { PER_PAGE } from '@/lib/search-params';
import { CatalogResults } from './catalog-results';
import { ProductCard, ProductCardSkeleton } from './product-card';
import { SearchBar } from './search-bar';
import { Chip, StoreDirectory } from './store-directory';
import { cn } from '@/lib/utils';

/** قسم متخصص (مواد غذائية / تحف وهدايا): تصفح بالمنتجات أو بالمتاجر، والبحث داخله لا يخرج منتجات غيره */
export function SectionView({ root, subs, initial, directory, section }: { root: Category; subs: Category[]; initial: SearchResult; directory: StoreDirectoryData; section: 'grocery' | 'gifts' }) {
  const [tab, setTab] = useState<'products' | 'stores'>('products');
  const [sub, setSub] = useState<string | null>(null);
  const [first, setFirst] = useState<Record<string, SearchResult>>({});
  const [ads, setAds] = useState<ProductCardData[]>([]);

  useEffect(() => {
    if (!sub || first[sub]) return;
    let alive = true;
    searchProducts(getSupabase(), { category: sub, limit: PER_PAGE }).then((r) => { if (alive) setFirst((f) => ({ ...f, [sub]: r })); }).catch(() => { if (alive) setSub(null); });
    return () => { alive = false; };
  }, [sub, first]);
  useEffect(() => {
    let alive = true;
    const sb = getSupabase();
    cached<ProductCardData[]>(`sponsored:${section}`, 5 * 60_000, async () => {
      const { data, error } = await sb.rpc('get_sponsored', { p_placement: 'feed', p_limit: 4, p_section: section });
      if (error) throw error;
      const l = (data ?? []) as ProductCardData[];
      l.forEach((x) => x.campaign_id && sb.rpc('ad_track', { p_campaign: x.campaign_id, p_event: 'view' }).then(() => {}));
      return l;
    }).then((l) => { if (alive) setAds(l); }).catch(() => {});
    return () => { alive = false; };
  }, [section]);

  const result = sub ? first[sub] : initial;
  return (
    <div className="space-y-5">
      <div role="tablist" className="grid grid-cols-2 gap-1 rounded-2xl bg-mist p-1">
        {([['products', 'المنتجات', LayoutGrid], ['stores', 'المتاجر', Store]] as const).map(([v, l, Icon]) => (
          <button key={v} role="tab" aria-selected={tab === v} onClick={() => setTab(v)}
            className={cn('flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition', tab === v ? 'bg-white text-ink shadow-soft' : 'text-ink-soft')}><Icon className="h-4 w-4" />{l}</button>
        ))}
      </div>
      {tab === 'stores' ? <StoreDirectory data={directory} categories={[root, ...subs]} root={root.id} /> : (
        <>
          <SearchBar path={`/${section}`} placeholder={`ابحث في ${root.name_ar}`} />
          {subs.length > 0 && (
            <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
              <Chip on={!sub} onClick={() => setSub(null)}>الكل</Chip>
              {subs.map((c) => <Chip key={c.id} on={sub === c.slug} onClick={() => setSub(sub === c.slug ? null : c.slug)}>{c.name_ar}</Chip>)}
            </div>
          )}
          {ads.length > 0 && !sub && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4">{ads.map((p) => <ProductCard key={p.campaign_id ?? p.id} p={{ ...p, sponsored: true }} />)}</div>
          )}
          {result ? <CatalogResults key={sub ?? 'all'} initial={result} category={sub ?? root.slug} />
            : <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{Array.from({ length: 6 }, (_, i) => <ProductCardSkeleton key={i} />)}</div>}
        </>
      )}
    </div>
  );
}
