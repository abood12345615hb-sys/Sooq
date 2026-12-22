import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStorage } from '../storage.ts';
import { syncOnce, type Rpc } from '../sync.ts';
import { mkOp, project } from '../project.ts';

const id = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
const exp = (i: number) => mkOp('s', 'd', 'expense', { doc_id: id(100 + i), amount: 5 }, new Date(1e12 + i * 1000).toISOString(), id(i));
const ok: Rpc = async (fn, a: any) => fn === 'erp_sync'
  ? { data: { results: a.p_ops.map((o: any) => ({ id: o.id, status: 'applied' })) }, error: null }
  : { data: { ops: [], last_seq: 0, more: false }, error: null };

test('نجاح الإرسال يعلّم العمليات متزامنة، وإعادة الإرسال duplicate لا تكرر', async () => {
  const s = createMemoryStorage(); await s.putOps([exp(1), exp(2)]);
  const r = await syncOnce(s, ok, 's', 'd');
  assert.equal(r.sent, 2); assert.equal((await s.pending()).length, 0);
  const dup: Rpc = async (fn, a: any) => ({ data: fn === 'erp_sync' ? { results: a.p_ops.map((o: any) => ({ id: o.id, status: 'duplicate' })) } : { ops: [], last_seq: 0, more: false }, error: null });
  await s.putOps([exp(3)]);
  assert.equal((await syncOnce(s, dup, 's', 'd')).sent, 1);
  assert.equal(project(await s.allOps()).docs.length, 3);
});

test('فشل الشبكة يُبقي العمليات معلّقة ويُرجع خطأ', async () => {
  const s = createMemoryStorage(); await s.putOps([exp(1)]);
  const r = await syncOnce(s, async () => { throw new Error('offline'); }, 's', 'd');
  assert.match(r.error!, /offline/); assert.equal((await s.pending()).length, 1);
});

test('عملية مرفوضة تبقى في السجل المحلي وتُسجَّل ولا تُعاد', async () => {
  const s = createMemoryStorage(); await s.putOps([exp(1)]);
  const rej: Rpc = async (fn, a: any) => fn === 'erp_sync'
    ? { data: { results: a.p_ops.map((o: any) => ({ id: o.id, status: 'rejected', reason: 'مبلغ غير صالح' })) }, error: null }
    : { data: { ops: [], last_seq: 0, more: false }, error: null };
  const r = await syncOnce(s, rej, 's', 'd');
  assert.equal(r.rejected.length, 1);
  assert.equal((await s.allOps()).length, 1);
  assert.equal((await s.pending()).length, 0);
  assert.match((await s.getMeta('rejections'))!, /مبلغ غير صالح/);
});

test('تحويل مرفوض ينشئ transfer_reject ويُرسَل ويعكس الخصم', async () => {
  const s = createMemoryStorage();
  const out = mkOp('s', 'd', 'transfer_out', { item_id: 'a', qty: 4 }, new Date(1e12).toISOString(), id(1));
  await s.putOps([mkOp('s', 'd', 'stock_adjust', { item_id: 'a', delta: 10, reason: 'initial' }, new Date(1e12 - 5000).toISOString(), id(2)), out]);
  const rpc: Rpc = async (fn, a: any) => fn === 'erp_sync'
    ? { data: { results: a.p_ops.map((o: any) => ({ id: o.id, status: o.type === 'transfer_out' ? 'rejected' : 'applied', reason: 'المتاح لا يكفي' })) }, error: null }
    : { data: { ops: [], last_seq: 0, more: false }, error: null };
  await syncOnce(s, rpc, 's', 'd');
  const st = project(await s.allOps());
  assert.equal(st.stock.a.qty, 10);
  assert.equal((await s.pending()).length, 0);
});

test('الجلب يضيف عمليات الأجهزة الأخرى ويحدّث المؤشر ويتابع حتى انتهاء more', async () => {
  const s = createMemoryStorage();
  let calls = 0;
  const rpc: Rpc = async (fn, a: any) => {
    if (fn === 'erp_sync') return { data: { results: [] }, error: null };
    calls++;
    return calls === 1
      ? { data: { ops: [{ ...exp(7), seq: 1 }], last_seq: 1, more: true }, error: null }
      : { data: { ops: [{ ...exp(8), seq: 2 }], last_seq: 2, more: false }, error: null };
  };
  const r = await syncOnce(s, rpc, 's', 'd');
  assert.equal(r.pulled, 2); assert.equal(await s.getMeta('pull_seq'), '2'); assert.equal((await s.pending()).length, 0);
});
