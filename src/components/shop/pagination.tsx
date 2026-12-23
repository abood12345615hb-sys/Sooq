import { cn } from '@/lib/utils';

export function Pagination({ total, page, perPage, onPage }: { total: number; page: number; perPage: number; onPage: (page: number) => void }) {
  const pages = Math.ceil(total / perPage);
  if (pages <= 1) return null;
  return (
    <nav className="mt-10 flex flex-wrap justify-center gap-1.5" aria-label="الصفحات">
      {Array.from({ length: Math.min(pages, 10) }, (_, i) => i + 1).map((p) => (
        <button key={p} onClick={() => onPage(p)} aria-current={p === page ? 'page' : undefined}
          className={cn('grid h-10 w-10 place-items-center rounded-xl text-sm font-semibold transition', p === page ? 'bg-brand-500 text-white shadow-glow' : 'bg-white ring-1 ring-slate-200 hover:ring-brand-300')}>{p}</button>
      ))}
    </nav>
  );
}
