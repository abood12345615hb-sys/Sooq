'use client';
import { useMemo, useState } from 'react';
import { MapPin, Search, Star, Store as StoreIcon } from 'lucide-react';
import type { Category, DirectoryStore, StoreDirectoryData } from '@/lib/types';
import { FastLink as Link } from '@/components/ui/fast-link';
import { EmptyState } from '@/components/ui/misc';
import { storeTone } from '@/lib/stories';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

const norm = (s: string) => s.replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim().toLowerCase();

/** قائمة المتاجر مع مرشحي النوع والقسم. الاختيارات مؤقتة ولا تُحفظ. لا يظهر إلا ما له متاجر فعلًا */
export function StoreDirectory({ data, categories, root }: { data: StoreDirectoryData; categories: Category[]; root?: number }) {
  const [type, setType] = useState<number | null>(null);
  const [cat, setCat] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const base = useMemo(() => (root ? data.stores.filter((s) => s.cats.includes(root)) : data.stores), [data.stores, root]);
  const ofType = useMemo(() => base.filter((s) => !type || s.types.includes(type)), [base, type]);
  const types = data.types.filter((t) => base.some((s) => s.types.includes(t.id)));
  const cats = categories.filter((c) => (root ? c.parent_id === root : !c.parent_id) && ofType.some((s) => s.cats.includes(c.id)));
  const term = norm(q);
  const list = ofType.filter((s) => (!cat || s.cats.includes(cat)) && (!term || norm(s.name).includes(term)));

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-muted" />
        <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={60} placeholder="ابحث باسم المتجر" aria-label="ابحث باسم المتجر" className="input h-12 pr-11" />
      </div>
      {types.length > 0 && (
        <Row label="نوع المتجر">
          <Chip on={!type} onClick={() => { setType(null); setCat(null); }}>الكل</Chip>
          {types.map((t) => <Chip key={t.id} on={type === t.id} onClick={() => { setType(type === t.id ? null : t.id); setCat(null); }}>{t.name}</Chip>)}
        </Row>
      )}
      {cats.length > 1 && (
        <Row label="ماذا يبيع">
          <Chip on={!cat} onClick={() => setCat(null)}>كل الأقسام</Chip>
          {cats.map((c) => <Chip key={c.id} on={cat === c.id} onClick={() => setCat(cat === c.id ? null : c.id)}>{c.name_ar}</Chip>)}
        </Row>
      )}
      {list.length ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 md:gap-4">{list.map((s) => <StoreCard key={s.id} s={s} />)}</div>
      ) : <EmptyState icon={<StoreIcon />} title="لا توجد متاجر مطابقة" text="غيّر النوع أو القسم لعرض متاجر أخرى." />}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div role="group" aria-label={label} className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">{children}</div>;
}
export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} aria-pressed={on} className={cn('chip', on && 'chip-on')}>{children}</button>;
}

function StoreCard({ s }: { s: DirectoryStore }) {
  return (
    <Link href={`/s/${s.slug}`} className="tile group flex items-center gap-4 p-4 transition hover:border-brand-200">
      <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-[20px] text-2xl font-bold text-white" style={{ background: storeTone(s.id) }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {s.logo_url ? <img src={s.logo_url} alt="" loading="lazy" className="h-full w-full object-cover" /> : s.name.slice(0, 1)}
      </span>
      <div className="min-w-0">
        <h2 className="truncate font-semibold group-hover:text-brand-600">{s.name}</h2>
        {s.description && <p className="line-clamp-1 text-xs text-ink-muted">{s.description}</p>}
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-soft">
          <span className="flex items-center gap-1"><Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />{Number(s.rating_avg).toFixed(1)} <span className="text-ink-muted">({formatNumber(s.rating_count)})</span></span>
          {s.city && <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{s.city}</span>}
          <span>{formatNumber(s.products)} منتج</span>
        </p>
      </div>
    </Link>
  );
}
