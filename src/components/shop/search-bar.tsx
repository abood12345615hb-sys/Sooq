'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ImageSearchButton } from './image-search-button';

export function SearchBar({ className, store, path: here, placeholder }: { className?: string; store?: string; path?: string; placeholder?: string }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  // تُقرأ كلمة البحث من الرابط بعد التحميل حتى يظهر الشريط مع الصفحة مباشرة
  useEffect(() => { const v = new URLSearchParams(window.location.search).get('q'); if (v) setQ(v.slice(0, 120)); }, []);
  return (
    <form
      role="search"
      className={cn('group relative', className)}
      onSubmit={(e) => {
        e.preventDefault();
        const term = q.trim().slice(0, 120);
        const path = here ?? (store ? `/s/${store}` : '/search');
        const url = term ? `${path}?q=${encodeURIComponent(term)}` : path;
        // داخل الصفحة نفسها تتغير النتائج مباشرة دون فتح صفحة جديدة
        if (window.location.pathname === path) window.history.pushState(null, '', url); else router.push(url);
      }}
    >
      <input
        value={q} onChange={(e) => setQ(e.target.value)} maxLength={120} enterKeyHint="search"
        placeholder={placeholder ?? (store ? 'ابحث داخل هذا المتجر' : 'ابحث عن منتج أو متجر أو ماركة')}
        style={{ paddingLeft: store || here ? 80 : 112 }}
        className="h-12 w-full rounded-2xl border border-transparent bg-mist pr-11 text-sm text-ink transition placeholder:text-xs placeholder:text-ink-muted focus:border-brand-300 focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand-500/10 md:placeholder:text-sm"
        aria-label="بحث"
      />
      <Search className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-muted transition group-focus-within:text-brand-500" />
      <div className="absolute left-1.5 top-1.5 flex items-center gap-1">
        {!store && !here && <ImageSearchButton />}
        <button className="h-9 rounded-xl bg-brand-500 px-4 text-sm font-medium text-white transition hover:bg-brand-600">
          بحث
        </button>
      </div>
    </form>
  );
}
