import type { Op } from './types.ts';

export type OpRecord = { op: Op; synced: boolean };

export interface Storage {
  /** يضيف العمليات التي لا يملكها؛ لا يستبدل الموجود (idempotent على المعرّف) */
  putOps(ops: Op[], synced?: boolean): Promise<number>;
  allRecords(): Promise<OpRecord[]>;
  allOps(): Promise<Op[]>;
  pending(): Promise<Op[]>;
  markSynced(ids: string[]): Promise<void>;
  getMeta(k: string): Promise<string | null>;
  setMeta(k: string, v: string): Promise<void>;
  clear(): Promise<void>;
}

export function createMemoryStorage(): Storage {
  const ops = new Map<string, OpRecord>();
  const meta = new Map<string, string>();
  return {
    async putOps(list, synced = false) { let n = 0; for (const op of list) if (!ops.has(op.id)) { ops.set(op.id, { op, synced }); n++; } return n; },
    async allRecords() { return [...ops.values()]; },
    async allOps() { return [...ops.values()].map((r) => r.op); },
    async pending() { return [...ops.values()].filter((r) => !r.synced).map((r) => r.op); },
    async markSynced(ids) { for (const id of ids) { const r = ops.get(id); if (r) r.synced = true; } },
    async getMeta(k) { return meta.get(k) ?? null; },
    async setMeta(k, v) { meta.set(k, v); },
    async clear() { ops.clear(); meta.clear(); },
  };
}

const req = <T,>(r: IDBRequest<T>) => new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const done = (tx: IDBTransaction) => new Promise<void>((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });

/** تخزين IndexedDB خام (بدون تبعيات). اسم القاعدة يحوي معرّف المتجر لعزل المتاجر على الجهاز نفسه */
export function createIdbStorage(dbName: string): Storage {
  let dbp: Promise<IDBDatabase> | null = null;
  const db = () => (dbp ??= new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(dbName, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('ops', { keyPath: 'op.id' }); r.result.createObjectStore('meta'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const all = async (): Promise<OpRecord[]> => req((await db()).transaction('ops').objectStore('ops').getAll());
  return {
    async putOps(list, synced = false) {
      const d = await db(); const tx = d.transaction('ops', 'readwrite'); const st = tx.objectStore('ops'); let n = 0;
      for (const op of list) { if (!(await req(st.getKey(op.id)))) { st.put({ op, synced }); n++; } }
      await done(tx); return n;
    },
    allRecords: all,
    async allOps() { return (await all()).map((r) => r.op); },
    async pending() { return (await all()).filter((r) => !r.synced).map((r) => r.op); },
    async markSynced(ids) {
      const d = await db(); const tx = d.transaction('ops', 'readwrite'); const st = tx.objectStore('ops');
      for (const id of ids) { const r = (await req(st.get(id))) as OpRecord | undefined; if (r && !r.synced) st.put({ ...r, synced: true }); }
      await done(tx);
    },
    async getMeta(k) { return ((await req((await db()).transaction('meta').objectStore('meta').get(k))) as string | undefined) ?? null; },
    async setMeta(k, v) { const d = await db(); const tx = d.transaction('meta', 'readwrite'); tx.objectStore('meta').put(v, k); await done(tx); },
    async clear() { const d = await db(); const tx = d.transaction(['ops', 'meta'], 'readwrite'); tx.objectStore('ops').clear(); tx.objectStore('meta').clear(); await done(tx); },
  };
}
