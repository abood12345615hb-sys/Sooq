import type { Storage } from './storage.ts';
import type { Op } from './types.ts';
import { mkOp } from './project.ts';

export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: any; error: { message: string } | null }>;
export type Rejection = { id: string; type: string; reason: string; at: string };
export type SyncResult = { sent: number; pulled: number; rejected: Rejection[]; error?: string };

const BATCH = 100;
const isTransfer = (t: string) => t === 'transfer_out' || t === 'transfer_in';

/**
 * يرسل العمليات المعلّقة على دفعات، ثم يجلب ما فعلته الأجهزة الأخرى.
 * المرفوض: يبقى في السجل المحلي (لا يضيع) ويُعلَّم ليُظهَر للتاجر ولا يُعاد إرساله؛
 * وإن كان تحويلًا تُنشأ عملية transfer_reject تعكس خصم المحل تلقائيًا.
 */
export async function syncOnce(s: Storage, rpc: Rpc, store: string, deviceId: string): Promise<SyncResult> {
  const out: SyncResult = { sent: 0, pulled: 0, rejected: [] };
  for (let round = 0; round < 3; round++) {
    const pending = (await s.pending()).sort((a, b) => (a.client_ts < b.client_ts ? -1 : 1));
    if (!pending.length) break;
    let newRejects = 0;
    for (let i = 0; i < pending.length; i += BATCH) {
      const batch = pending.slice(i, i + BATCH);
      let res;
      try { res = await rpc('erp_sync', { p_store: store, p_ops: batch }); }
      catch (e: any) { return { ...out, error: e?.message ?? 'تعذر الاتصال' }; }
      if (res.error) return { ...out, error: res.error.message };
      const byId = new Map<string, { status: string; reason?: string }>((res.data?.results ?? []).map((r: any) => [r.id, r]));
      const ok: string[] = [];
      for (const op of batch) {
        const r = byId.get(op.id);
        if (!r) continue; // لم يُرجع الخادم نتيجة: تبقى معلّقة
        if (r.status === 'applied' || r.status === 'duplicate') { ok.push(op.id); out.sent++; continue; }
        const rej: Rejection = { id: op.id, type: op.type, reason: r.reason ?? 'مرفوضة', at: new Date().toISOString() };
        out.rejected.push(rej); ok.push(op.id); newRejects++;
        const prev = JSON.parse((await s.getMeta('rejections')) ?? '[]') as Rejection[];
        await s.setMeta('rejections', JSON.stringify([...prev, rej].slice(-200)));
        if (isTransfer(op.type)) {
          await s.putOps([mkOp(store, deviceId, 'transfer_reject', { ref_op: op.id, reason: rej.reason }, new Date().toISOString())]);
        }
      }
      await s.markSynced(ok);
    }
    if (!newRejects) break;
  }
  // الجلب
  for (let guard = 0; guard < 200; guard++) {
    const since = Number((await s.getMeta('pull_seq')) ?? '0');
    let res;
    try { res = await rpc('erp_pull', { p_store: store, p_since: since, p_limit: 500 }); }
    catch (e: any) { return { ...out, error: e?.message ?? 'تعذر الاتصال' }; }
    if (res.error) return { ...out, error: res.error.message };
    const ops = (res.data?.ops ?? []) as (Op & { seq: number })[];
    out.pulled += await s.putOps(ops.map(({ seq: _s, ...o }) => o as Op), true);
    await s.setMeta('pull_seq', String(res.data?.last_seq ?? since));
    if (!res.data?.more) break;
  }
  return out;
}
