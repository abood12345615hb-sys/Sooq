'use client';
/* eslint-disable @next/next/no-img-element */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Camera, CheckCircle2, ImageOff, RotateCcw, SearchX } from 'lucide-react';
import { ImageSearchButton } from '@/components/shop/image-search-button';
import { ProductGrid } from '@/components/shop/product-grid';
import { Button } from '@/components/ui/button';
import { EmptyState, Skeleton } from '@/components/ui/misc';
import { searchByImage, type ImageSearchResult } from '@/lib/image-search';
import { useImageSearchStore } from '@/stores/image-search-store';
import { errorMessage } from '@/lib/utils';

const pickClass = 'inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-brand-500 px-5 text-sm font-medium text-white transition hover:bg-brand-600';

export function ImageResults() {
  const { blob, preview, stamp } = useImageSearchStore();
  const [data, setData] = useState<ImageSearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback((signal?: AbortSignal) => {
    if (!blob) return;
    setData(null); setError(null);
    searchByImage(blob, signal).then(setData).catch((e) => { if (!signal?.aborted) setError(errorMessage(e)); });
  }, [blob]);
  useEffect(() => { const c = new AbortController(); run(c.signal); return () => c.abort(); }, [run, stamp]);

  const another = <ImageSearchButton className={pickClass}><Camera className="h-4 w-4" /> صورة أخرى</ImageSearchButton>;

  if (!blob) {
    return (
      <div className="container py-10">
        <EmptyState icon={<Camera />} title="البحث بالصورة" text="التقط صورة للمنتج أو اخترها من المعرض لنبحث عن المطابق له."
          action={<ImageSearchButton className={pickClass}><Camera className="h-4 w-4" /> اختر صورة</ImageSearchButton>} />
      </div>
    );
  }
  const none = data && !data.exact.length && !data.similar.length;

  return (
    <div className="container space-y-7 py-6 md:py-8">
      <div className="flex items-center gap-4">
        <img src={preview!} alt="صورة البحث" className="h-24 w-24 shrink-0 rounded-2xl border border-line bg-white object-cover" />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-extrabold md:text-2xl">نتائج البحث بالصورة</h1>
          <p className="mb-2.5 mt-0.5 text-sm text-ink-soft" aria-live="polite">
            {error ? 'لم يكتمل البحث' : !data ? 'نقارن صورتك بمنتجات المتاجر…' : data.exact.length ? 'وجدنا المنتج المطابق لصورتك' : none ? 'لا يوجد منتج مشابه حاليًا' : 'لم نجد مطابقًا تمامًا، وهذه أقرب المنتجات'}
          </p>
          {another}
        </div>
      </div>

      {error ? (
        <EmptyState icon={<ImageOff />} title="تعذّر البحث" text={error} action={<Button onClick={() => run()}><RotateCcw className="h-4 w-4" /> إعادة المحاولة</Button>} />
      ) : !data ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="aspect-[3/4]" />)}</div>
      ) : none ? (
        <EmptyState icon={<SearchX />} title="لم نجد منتجًا مشابهًا" text="صوّر المنتج وحده من زاوية واضحة، أو تصفّح الأقسام."
          action={<Link href="/categories" className="font-bold text-brand-600">تصفّح الأقسام</Link>} />
      ) : (
        <>
          {data.exact.length > 0 && (
            <section>
              <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold"><CheckCircle2 className="h-5 w-5 text-emerald-600" /> مطابق لصورتك</h2>
              <ProductGrid items={data.exact} priorityCount={2} />
            </section>
          )}
          {data.similar.length > 0 && (
            <section>
              <h2 className="mb-3 text-lg font-semibold">منتجات مشابهة</h2>
              <ProductGrid items={data.similar} />
            </section>
          )}
        </>
      )}
    </div>
  );
}
