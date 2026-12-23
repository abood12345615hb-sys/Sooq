'use client';
import { Suspense, useCallback, useLayoutEffect, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

function Reader({ onChange }: { onChange: (qs: string) => void }) {
  const qs = useSearchParams().toString();
  useIsoLayoutEffect(() => { onChange(qs); }, [qs, onChange]);
  return null;
}

/**
 * وسائط الرابط (?sort=…) داخل المتصفح مع بقاء الصفحة ثابتة ومخزّنة قريبًا من المستخدم.
 * قارئ الوسائط معزول في عنصر فارغ، فلا يُعاد رسم المنتجات الجاهزة في الصفحة.
 */
export function useUrlParams() {
  const [qs, setQs] = useState('');
  const reader = <Suspense><Reader onChange={setQs} /></Suspense>;
  /** تغيير الوسائط فورًا دون أي طلب للخادم */
  const update = useCallback((patch: Record<string, string | null>, scrollTop = false) => {
    const p = new URLSearchParams(window.location.search);
    Object.entries(patch).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
    const s = p.toString();
    window.history.pushState(null, '', `${window.location.pathname}${s ? `?${s}` : ''}`);
    if (scrollTop) window.scrollTo(0, 0);
  }, []);
  return { qs, reader, update };
}
