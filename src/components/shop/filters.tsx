'use client';
import { useEffect, useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { cn } from '@/lib/utils';

const SORTS = [
  { v: 'relevance', l: 'الأكثر صلة' }, { v: 'newest', l: 'الأحدث' }, { v: 'trending', l: 'الرائج' },
  { v: 'price_asc', l: 'السعر: الأقل' }, { v: 'price_desc', l: 'السعر: الأعلى' }, { v: 'rating', l: 'الأعلى تقييمًا' }, { v: 'discount', l: 'أكبر خصم' },
];

type Params = Record<string, string | undefined>;

export function Filters({ total, params, onChange }: { total?: number; params: Params; onChange: (patch: Record<string, string | null>) => void }) {
  const [open, setOpen] = useState(false);
  const [min, setMin] = useState(params.min ?? ''); const [max, setMax] = useState(params.max ?? '');
  useEffect(() => { setMin(params.min ?? ''); setMax(params.max ?? ''); }, [params.min, params.max]);
  const sort = params.sort ?? (params.q ? 'relevance' : 'newest');

  return (
    <div className="mb-6 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="ml-auto text-sm text-ink-soft">{total === undefined ? <span className="skeleton inline-block h-4 w-14 align-middle" /> : <><b className="text-ink">{total}</b> منتج</>}</p>
        <button onClick={() => setOpen((v) => !v)} className={cn('flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold ring-1 transition', open ? 'bg-brand-50 text-brand-700 ring-brand-200' : 'bg-white ring-slate-200')}>
          <SlidersHorizontal className="h-4 w-4" /> تصفية
        </button>
        <div className="scrollbar-none flex max-w-full gap-1.5 overflow-x-auto">
          {SORTS.filter((s) => s.v !== 'relevance' || params.q).map((s) => (
            <button key={s.v} onClick={() => onChange({ sort: s.v })}
              className={cn('whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition', sort === s.v ? 'bg-ink text-white' : 'bg-white text-ink-soft ring-1 ring-slate-200 hover:ring-brand-300')}>
              {s.l}
            </button>
          ))}
        </div>
      </div>
      {open && (
        <div className="card flex flex-wrap items-end gap-3 p-4">
          <div><label className="label">أقل سعر</label><input className="input w-32" inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ''))} /></div>
          <div><label className="label">أعلى سعر</label><input className="input w-32" inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ''))} /></div>
          <label className="flex h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-brand-500" checked={params.stock === '1'} onChange={(e) => onChange({ stock: e.target.checked ? '1' : null })} /> المتوفر فقط
          </label>
          <button onClick={() => onChange({ min: min || null, max: max || null })} className="h-11 rounded-xl bg-brand-500 px-5 text-sm font-semibold text-white">تطبيق</button>
          {(params.min || params.max || params.stock) && (
            <button onClick={() => { setMin(''); setMax(''); onChange({ min: null, max: null, stock: null }); }} className="flex h-11 items-center gap-1 text-sm text-red-600"><X className="h-4 w-4" /> مسح</button>
          )}
        </div>
      )}
    </div>
  );
}
