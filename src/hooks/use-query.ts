'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchShared, peek, put } from '@/lib/client-cache';
import { errorMessage } from '@/lib/utils';

type Options = {
  /** مفتاح الذاكرة المؤقتة: عند العودة للصفحة تظهر البيانات فورًا ثم تُحدَّث في الخلفية */
  key?: string | null;
  /** مدة (مللي ثانية) لا يُعاد خلالها الطلب إطلاقًا */
  ttl?: number;
};

/** جلب بيانات بسيط مع حالة تحميل وخطأ وإعادة تحميل، وذاكرة مؤقتة اختيارية */
export function useQuery<T>(fn: () => Promise<T>, deps: unknown[] = [], { key = null, ttl = 15_000 }: Options = {}) {
  const [data, setState] = useState<T | null>(() => (key ? peek<T>(key)?.v ?? null : null));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => !(key && peek(key)));
  const fnRef = useRef(fn); fnRef.current = fn;
  const keyRef = useRef(key); keyRef.current = key;
  const seq = useRef(0); // رد قديم يصل متأخرًا لا يستبدل الأحدث

  const run = useCallback(async (quiet: boolean, share: boolean) => {
    const n = ++seq.current; const k = keyRef.current;
    if (!quiet) setLoading(true);
    try {
      const v = await (k && share ? fetchShared(k, () => fnRef.current()) : fnRef.current());
      if (n !== seq.current) return;
      if (k && !share) put(k, v);
      setState(() => v); setError(null);
    } catch (e) {
      if (n === seq.current) setError(errorMessage(e));
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, []);

  /** بعد أي تعديل: طلب جديد دائمًا (لا يُدمج مع طلب بدأ قبل التعديل) */
  const reload = useCallback(() => run(!!(keyRef.current && peek(keyRef.current)), false), [run]);

  useEffect(() => {
    const hit = key ? peek<T>(key) : undefined;
    if (hit) {
      setState(() => hit.v); setError(null); setLoading(false);
      if (hit.age < ttl) { seq.current++; return; }
    }
    run(!!hit, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, key]);
  useEffect(() => () => { seq.current++; }, []);

  const setData = useCallback((v: T | null) => {
    seq.current++;
    if (keyRef.current) put(keyRef.current, v);
    setState(() => v); setLoading(false);
  }, []);
  return { data, error, loading, reload, setData };
}
