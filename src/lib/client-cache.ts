/**
 * ذاكرة مؤقتة صغيرة داخل التبويب: تمنع تكرار الطلب نفسه خلال مدة قصيرة، وتدمج الطلبات المتزامنة في طلب واحد.
 * لا تُكتب على الجهاز، ولها حد أقصى، وتُفرَّغ عند تغيّر الحساب.
 */
type Entry = { v: unknown; t: number };
const MAX = 60;
const store = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();
let epoch = 0; // يتغيّر عند التفريغ فلا يُحفظ رد طلب بدأ قبله

export function peek<T>(key: string): { v: T; age: number } | undefined {
  const e = store.get(key);
  return e ? { v: e.v as T, age: Date.now() - e.t } : undefined;
}

export function put(key: string, v: unknown, keepAge = false) {
  const t = keepAge ? store.get(key)?.t ?? Date.now() : Date.now();
  store.delete(key); // إعادة الإدراج تجعله الأحدث استخدامًا
  store.set(key, { v, t });
  if (store.size > MAX) store.delete(store.keys().next().value!);
}

export function fetchShared<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const running = inflight.get(key);
  if (running) return running as Promise<T>;
  const mine = epoch;
  const p = fn()
    .then((v) => { if (mine === epoch) put(key, v); return v; })
    .finally(() => { if (inflight.get(key) === p) inflight.delete(key); });
  inflight.set(key, p);
  return p;
}

export function cached<T>(key: string, ttl: number, fn: () => Promise<T>): Promise<T> {
  const hit = peek<T>(key);
  return hit && hit.age < ttl ? Promise.resolve(hit.v) : fetchShared(key, fn);
}

/** بلا وسيط: تفريغ كامل (عند تغيّر الحساب). مع وسيط: كل المفاتيح التي تبدأ به */
export function clearCache(prefix?: string) {
  if (!prefix) { epoch++; store.clear(); inflight.clear(); return; }
  for (const k of [...store.keys()]) if (k.startsWith(prefix)) store.delete(k);
  for (const k of [...inflight.keys()]) if (k.startsWith(prefix)) inflight.delete(k);
}
