'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getSupabase } from '@/lib/supabase/client';
import { useMerchant } from '@/hooks/use-merchant';
import { createIdbStorage, type Storage } from '@/lib/erp/storage';
import { project, emptyState, mkOp } from '@/lib/erp/project';
import { syncOnce, type Rejection, type Rpc } from '@/lib/erp/sync';
import type { Op, OpType, State } from '@/lib/erp/types';

export type ErpStatus = { global_enabled: boolean; readable: boolean; writable: boolean; grant_ends_at: string | null; plan_ends_at: string | null; grant_note: string | null };
const MAX_OFFLINE_DAYS = 14; // يُطلب اتصال بعد هذه المدة للتحقق من الاشتراك
const DEVICE_KEY = 'sawqy-erp-device';

type Value = {
  ready: boolean; online: boolean; syncing: boolean; pending: number; state: State;
  status: ErpStatus | null; statusStale: boolean; writable: boolean; readable: boolean; showCost: boolean;
  rejections: Rejection[]; lastSync: string | null; storage: Storage; deviceId: string; storeId: string; storeName: string;
  addOp: (type: OpType, payload: any) => Promise<Op>;
  syncNow: () => Promise<void>; reload: () => Promise<void>;
};
const Ctx = createContext<Value | null>(null);

function deviceId(): string {
  try {
    let d = localStorage.getItem(DEVICE_KEY);
    if (!d) { d = crypto.randomUUID(); localStorage.setItem(DEVICE_KEY, d); }
    return d;
  } catch { return 'unknown'; }
}

export function ErpProvider({ children }: { children: React.ReactNode }) {
  const sb = getSupabase();
  const { store, can } = useMerchant();
  const storeId = store?.id ?? '';
  const storage = useMemo(() => createIdbStorage(`sawqy-erp-${storeId || 'none'}`), [storeId]);
  const [ops, setOps] = useState<Op[]>([]);
  const [pending, setPending] = useState(0);
  const [ready, setReady] = useState(false);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [status, setStatus] = useState<ErpStatus | null>(null);
  const [statusAt, setStatusAt] = useState<number>(0);
  const [rejections, setRejections] = useState<Rejection[]>([]);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const busy = useRef(false);
  const dev = useMemo(() => (typeof window === 'undefined' ? 'ssr' : deviceId()), []);

  const reload = useCallback(async () => {
    setOps(await storage.allOps());
    setPending((await storage.pending()).length);
    try { setRejections(JSON.parse((await storage.getMeta('rejections')) ?? '[]')); } catch { setRejections([]); }
    setLastSync(await storage.getMeta('last_sync'));
  }, [storage]);

  const loadStatus = useCallback(async () => {
    if (!storeId) return;
    const { data, error } = await sb.rpc('erp_status', { p_store: storeId });
    if (!error && data) {
      setStatus(data as ErpStatus); setStatusAt(Date.now());
      await storage.setMeta('status', JSON.stringify({ s: data, at: Date.now() }));
      return;
    }
    const raw = await storage.getMeta('status');
    if (raw) { try { const j = JSON.parse(raw); setStatus(j.s); setStatusAt(j.at); } catch { /* */ } }
  }, [sb, storeId, storage]);

  const syncNow = useCallback(async () => {
    if (!storeId || busy.current || !navigator.onLine) return;
    busy.current = true; setSyncing(true);
    try {
      const rpc: Rpc = (fn, args) => sb.rpc(fn, args) as any;
      const r = await syncOnce(storage, rpc, storeId, dev);
      if (!r.error) await storage.setMeta('last_sync', new Date().toISOString());
      setOnline(!r.error || !/fetch|network|offline|اتصال/i.test(r.error));
    } finally { busy.current = false; setSyncing(false); await reload(); }
  }, [sb, storeId, storage, dev, reload]);

  // التهيئة: التخزين الدائم، الحالة، عامل الخدمة، أول مزامنة
  useEffect(() => {
    if (!storeId) return;
    let off = false;
    (async () => {
      try { await navigator.storage?.persist?.(); } catch { /* */ }
      await reload(); await loadStatus();
      if (off) return;
      setReady(true);
      if ('serviceWorker' in navigator) {
        try {
          const reg = await navigator.serviceWorker.register('/erp-sw.js', { scope: '/merchant/erp/' });
          const sw = reg.active ?? (await navigator.serviceWorker.ready).active;
          sw?.postMessage('precache');
        } catch { /* غير مدعوم */ }
      }
      await syncNow(); await loadStatus();
    })();
    return () => { off = true; };
  }, [storeId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const on = () => { setOnline(true); syncNow(); loadStatus(); };
    const offl = () => setOnline(false);
    setOnline(navigator.onLine);
    window.addEventListener('online', on); window.addEventListener('offline', offl);
    const t = setInterval(() => { if (navigator.onLine) syncNow(); }, 60000);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', offl); clearInterval(t); };
  }, [syncNow, loadStatus]);

  const addOp = useCallback(async (type: OpType, payload: any) => {
    const op = mkOp(storeId, dev, type, payload, new Date().toISOString());
    await storage.putOps([op]);
    await reload();
    if (navigator.onLine) syncNow();
    return op;
  }, [storeId, dev, storage, reload, syncNow]);

  const state = useMemo(() => (ops.length ? project(ops) : emptyState()), [ops]);
  const statusStale = !!status && statusAt > 0 && Date.now() - statusAt > MAX_OFFLINE_DAYS * 86400000;
  const value: Value = {
    ready, online, syncing, pending, state, status, statusStale,
    writable: !!status?.writable && !statusStale, readable: !!status?.readable,
    showCost: can('finance'), rejections, lastSync, storage, deviceId: dev, storeId, storeName: store?.name ?? '',
    addOp, syncNow, reload,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useErp() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useErp outside provider');
  return v;
}
