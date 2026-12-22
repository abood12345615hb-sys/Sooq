import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStorage } from '../storage.ts';
import { exportBackup, importBackup } from '../backup.ts';
import { mkOp } from '../project.ts';

const mk = (i: number) => mkOp('s', 'd', 'expense', { doc_id: `e${i}`, amount: i }, new Date(1e12 + i * 1000).toISOString(), `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
const seed = async () => { const s = createMemoryStorage(); await s.putOps([mk(1), mk(2)], true); await s.putOps([mk(3)]); return s; };

test('تصدير ثم دمج في تخزين فارغ يعيد نفس العمليات وحالة المزامنة', async () => {
  const src = await seed(), dst = createMemoryStorage();
  const r = await importBackup(dst, await exportBackup(src), 'merge');
  assert.equal(r.added, 3);
  assert.deepEqual((await dst.allOps()).map((o) => o.id).sort(), (await src.allOps()).map((o) => o.id).sort());
  assert.equal((await dst.pending()).length, 1);
});

test('الاستيراد مرتين بالدمج لا يكرر', async () => {
  const src = await seed(), dst = createMemoryStorage(), f = await exportBackup(src);
  await importBackup(dst, f, 'merge');
  assert.equal((await importBackup(dst, f, 'merge')).added, 0);
  assert.equal((await dst.allOps()).length, 3);
});

test('استرجاع نسخة قديمة بالدمج لا يفقد عمليات أحدث', async () => {
  const src = await seed(), f = await exportBackup(src);
  await src.putOps([mk(4)]);
  await importBackup(src, f, 'merge');
  assert.equal((await src.allOps()).length, 4);
});

test('التشفير: كلمة صحيحة تعمل وخاطئة أو غائبة ترمي خطأ', async () => {
  const src = await seed(), f = await exportBackup(src, { password: 'سر123' });
  await assert.rejects(importBackup(createMemoryStorage(), f, 'merge', { password: 'خطأ' }), /كلمة المرور/);
  await assert.rejects(importBackup(createMemoryStorage(), f, 'merge'), /مشفّر/);
  const ok = createMemoryStorage();
  assert.equal((await importBackup(ok, f, 'merge', { password: 'سر123' })).added, 3);
});

test('الاستبدال يعيد الجهاز لحالة النسخة ويصفّر مؤشر الجلب', async () => {
  const src = await seed(), f = await exportBackup(src);
  await src.putOps([mk(9)]); await src.setMeta('pull_seq', '50');
  await importBackup(src, f, 'replace');
  assert.equal((await src.allOps()).length, 3);
  assert.equal(await src.getMeta('pull_seq'), '0');
});

test('ملف تالف يرمي خطأً مفهومًا', async () => {
  await assert.rejects(importBackup(createMemoryStorage(), new TextEncoder().encode('not json'), 'merge'), /غير صالح/);
});
