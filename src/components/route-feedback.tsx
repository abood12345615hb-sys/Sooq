'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';

/** بعد هذه المدة من الضغط يظهر هيكل الصفحة التالية بدل بقاء الصفحة القديمة جامدة */
const SKELETON_AFTER = 120;
const GIVE_UP = 12_000;

/**
 * استجابة فورية للضغط على أي رابط: شريط علوي في اللحظة نفسها، ثم هيكل الصفحة المطلوبة إن تأخر وصولها.
 */
export function RouteFeedback() {
  const path = usePathname();
  const [target, setTarget] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    const stop = () => { timers.current.forEach(clearTimeout); timers.current = []; setTarget(null); setSlow(false); };
    const onClick = (e: MouseEvent) => {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const el = e.target as Element | null;
      const a = el?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      const btn = el!.closest('button');
      if (btn && a.contains(btn)) return; // زر داخل بطاقة (إضافة للسلة/المفضلة) وليس انتقالًا
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || u.pathname === location.pathname) return;
      stop();
      setTarget(u.pathname);
      timers.current = [setTimeout(() => setSlow(true), SKELETON_AFTER), setTimeout(stop, GIVE_UP)];
    };
    document.addEventListener('click', onClick);
    window.addEventListener('popstate', stop);
    return () => { document.removeEventListener('click', onClick); window.removeEventListener('popstate', stop); stop(); };
  }, []);

  // وصلت الصفحة الجديدة
  useEffect(() => { timers.current.forEach(clearTimeout); timers.current = []; setTarget(null); setSlow(false); }, [path]);

  if (!target) return null;
  const shop = !/^\/(admin|merchant|hub|courier|auth)(\/|$)/.test(target) && !/^\/(admin|merchant|hub|courier|auth)(\/|$)/.test(path);
  return (
    <>
      <div className="route-bar" role="progressbar" aria-label="جارٍ فتح الصفحة" />
      {slow && shop && (
        <div className="fixed inset-x-0 bottom-0 z-[35] overflow-hidden bg-surface" aria-hidden
          style={{ top: document.querySelector('header')?.getBoundingClientRect().bottom ?? 0 }}>
          <div className="container py-5">{/^\/p\//.test(target) ? <ProductSkeleton /> : /^\/(account|cart|checkout|sell)/.test(target) ? <ListSkeleton /> : <GridSkeleton />}</div>
        </div>
      )}
    </>
  );
}

const Bone = ({ className }: { className: string }) => <div className={`skeleton ${className}`} />;
function GridSkeleton() {
  return (
    <>
      <Bone className="mb-5 h-8 w-40" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {[1, 2, 3, 4, 5, 6].map((i) => <div key={i} className="tile p-2.5"><Bone className="aspect-square" /><Bone className="mt-3 h-4" /><Bone className="mt-2 h-4 w-1/2" /></div>)}
      </div>
    </>
  );
}
function ProductSkeleton() {
  return <div className="grid gap-6 md:grid-cols-2"><Bone className="aspect-square rounded-card" /><div className="space-y-4"><Bone className="h-7 w-3/4" /><Bone className="h-9 w-1/3" /><Bone className="h-12" /></div></div>;
}
function ListSkeleton() {
  return <div className="space-y-3"><Bone className="mb-5 h-8 w-32" />{[1, 2, 3, 4].map((i) => <Bone key={i} className="h-24 rounded-card" />)}</div>;
}
