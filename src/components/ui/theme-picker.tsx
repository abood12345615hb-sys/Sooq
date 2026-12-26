'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Check, Moon, Sun } from 'lucide-react';
import { applyTheme, readTheme, THEMES } from '@/lib/theme';
import { cn } from '@/lib/utils';

const subscribe = (fn: () => void) => { window.addEventListener('sawqy-theme', fn); window.addEventListener('storage', fn); return () => { window.removeEventListener('sawqy-theme', fn); window.removeEventListener('storage', fn); }; };
export const useTheme = () => useSyncExternalStore(subscribe, readTheme, () => 'light' as const);

function Options({ onPick }: { onPick?: () => void }) {
  const now = useTheme();
  return (
    <div role="radiogroup" aria-label="مظهر التطبيق" className="grid grid-cols-3 gap-2">
      {THEMES.map((t) => (
        <button key={t.v} role="radio" aria-checked={now === t.v} onClick={() => { applyTheme(t.v); onPick?.(); }}
          className={cn('rounded-2xl p-2 text-center text-xs font-semibold ring-2 transition', now === t.v ? 'text-brand-700 ring-brand-500' : 'text-ink-soft ring-line hover:ring-brand-300')}>
          <span className="relative mb-1.5 block h-14 overflow-hidden rounded-xl border border-line" style={{ background: t.page }}>
            <span className="absolute inset-x-2 bottom-0 top-3 rounded-t-lg" style={{ background: t.card }} />
            <span className="absolute right-4 top-5 h-1.5 w-7 rounded-full" style={{ background: t.accent }} />
            {now === t.v && <span className="absolute bottom-1 left-1 grid h-5 w-5 place-items-center rounded-full bg-brand-500 text-white"><Check className="h-3 w-3" /></span>}
          </span>
          {t.l}
        </button>
      ))}
    </div>
  );
}

/** زر أعلى الصفحة الرئيسية */
export function ThemeButton() {
  const now = useTheme();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [open]);
  return (
    <div className="relative">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label="تغيير المظهر" className="grid h-11 w-11 place-items-center rounded-2xl bg-mist text-ink transition hover:bg-brand-50 md:h-12 md:w-12">
        {now === 'light' ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="animate-fade-in absolute left-0 z-20 mt-2 w-72 rounded-3xl border border-line bg-white p-3 shadow-lift"><Options onPick={() => setOpen(false)} /></div>
        </>
      )}
    </div>
  );
}

/** قسم المظهر في صفحة حسابي */
export function ThemeSection() {
  return (
    <section className="tile p-4 md:p-6">
      <h2 className="mb-3 text-lg font-semibold">مظهر التطبيق</h2>
      <div className="max-w-md"><Options /></div>
    </section>
  );
}
