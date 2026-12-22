import { test } from 'node:test';
import assert from 'node:assert/strict';
import { project, buildSale, buildReturn, buildPurchase, mkOp, emptyState } from '../project.ts';
import { r2 } from '../money.ts';
import { dailyCash, profit, debts, lowStock } from '../reports.ts';

const S = 'store-1', D = 'dev-1';
let n = 0;
const T = (min: number) => new Date(Date.UTC(2026, 11, 5, 6, 0, min)).toISOString(); // 09:00 بتوقيت عدن
const op = (type: any, payload: any) => { n++; return mkOp(S, D, type, payload, T(n), `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`); };
const item = (id: string, price: number, extra: any = {}) => op('item_upsert', { id, name: id, unit: 'قطعة', price, cost: 0, min_qty: 2, version: 1, ...extra });

test('بيع على رصيد صفر يسجَّل ويصبح الرصيد سالبًا بعلامة جرد', () => {
  const ops = [item('a', 10)];
  let st = project(ops);
  ops.push(op('sale', buildSale(st, { lines: [{ item_id: 'a', qty: 2, price: 10 }], discount: 0, paid: 20 })));
  st = project(ops);
  assert.equal(st.stock.a.qty, -2);
  assert.equal(st.stock.a.needsCount, true);
  assert.equal(st.cash, 20);
});

test('المتوسط المرجح للتكلفة وتثبيت التكلفة في عملية البيع', () => {
  const ops = [item('a', 10)];
  ops.push(op('purchase', buildPurchase({ lines: [{ item_id: 'a', qty: 10, cost: 4 }], paid: 40 })));
  ops.push(op('purchase', buildPurchase({ lines: [{ item_id: 'a', qty: 10, cost: 6 }], paid: 60 })));
  let st = project(ops);
  assert.equal(st.stock.a.avgCost, 5);
  const sale = buildSale(st, { lines: [{ item_id: 'a', qty: 4, price: 10 }], discount: 0, paid: 40 });
  assert.equal(sale.cogs, 20);
  ops.push(op('sale', sale));
  // شراء لاحق بسعر مختلف لا يغيّر تكلفة البيع المثبتة
  ops.push(op('purchase', buildPurchase({ lines: [{ item_id: 'a', qty: 10, cost: 100 }], paid: 1000 })));
  st = project(ops);
  assert.equal(st.docs.find((d) => d.kind === 'sale')!.cogs, 20);
});

test('كمية عشرية مع خصم تعطي إجماليًا بتقريب صحيح', () => {
  const st = project([item('k', 3.3)]);
  const p = buildSale(st, { lines: [{ item_id: 'k', qty: 1.5, price: 3.3 }], discount: 0.5, paid: 4.45 });
  assert.equal(p.total, r2(4.95 - 0.5));
  assert.equal(p.total, 4.45);
});

test('بيع آجل بدفعة جزئية يسجل دين العميل ثم يسدَّد', () => {
  const ops = [item('a', 10), op('party_upsert', { id: 'c1', name: 'علي', kind: 'customer' })];
  let st = project(ops);
  ops.push(op('sale', buildSale(st, { party_id: 'c1', lines: [{ item_id: 'a', qty: 5, price: 10 }], discount: 0, paid: 20 })));
  st = project(ops);
  assert.equal(st.balance.c1, 30);
  ops.push(op('debt_payment', { doc_id: 'p1', party_id: 'c1', amount: 30, direction: 'in' }));
  st = project(ops);
  assert.equal(st.balance.c1, 0);
  assert.equal(st.cash, 50);
});

test('إسقاط العملية نفسها مرتين لا يكرر أثرها', () => {
  const st0 = project([item('a', 10)]);
  const sale = op('sale', buildSale(st0, { lines: [{ item_id: 'a', qty: 1, price: 10 }], discount: 0, paid: 10 }));
  const once = project([item('a', 10), sale]);
  const twice = project([item('a', 10), sale, sale]);
  assert.deepEqual(twice, once);
});

test('مرتجع العميل يعيد الكمية ويخفض النقد', () => {
  const ops = [item('a', 10)];
  ops.push(op('purchase', buildPurchase({ lines: [{ item_id: 'a', qty: 10, cost: 4 }], paid: 40 })));
  let st = project(ops);
  ops.push(op('sale', buildSale(st, { lines: [{ item_id: 'a', qty: 3, price: 10 }], discount: 0, paid: 30 })));
  st = project(ops);
  ops.push(op('sale_return', buildReturn(st, { lines: [{ item_id: 'a', qty: 1, price: 10 }], refund: 10 })));
  st = project(ops);
  assert.equal(st.stock.a.qty, 8);
  assert.equal(st.cash, -40 + 30 - 10);
});

test('رفض التحويل يعكس خصم المحل مرة واحدة فقط', () => {
  const ops = [item('a', 10, { linked_offer_id: 'o1' }), op('stock_adjust', { item_id: 'a', delta: 10, reason: 'initial' })];
  const out = op('transfer_out', { item_id: 'a', qty: 4 });
  ops.push(out);
  assert.equal(project(ops).stock.a.qty, 6);
  const rej = op('transfer_reject', { ref_op: out.id, reason: 'x' });
  ops.push(rej, rej, op('transfer_reject', { ref_op: out.id, reason: 'x' }));
  assert.equal(project(ops).stock.a.qty, 10);
});

test('التقارير: صندوق اليوم والربح والنواقص والديون', () => {
  const ops = [item('a', 10, { min_qty: 5 }), op('party_upsert', { id: 'c1', name: 'علي', kind: 'customer' })];
  ops.push(op('purchase', buildPurchase({ lines: [{ item_id: 'a', qty: 10, cost: 4 }], paid: 40 })));
  let st = project(ops);
  ops.push(op('sale', buildSale(st, { party_id: 'c1', lines: [{ item_id: 'a', qty: 6, price: 10 }], discount: 0, paid: 30 })));
  ops.push(op('expense', { doc_id: 'e1', amount: 5, category: 'كهرباء' }));
  st = project(ops);
  const day = '2026-12-05';
  const c = dailyCash(st, day);
  assert.equal(c.in, 30); assert.equal(c.out, 45); assert.equal(c.net, -15);
  const p = profit(st, day, day);
  assert.equal(p.revenue, 60); assert.equal(p.cogs, 24); assert.equal(p.expenses, 5); assert.equal(p.profit, 31);
  assert.deepEqual(lowStock(st).map((x) => x.id), ['a']);
  assert.equal(debts(st, '2026-12-06T00:00:00Z')[0].balance, 30);
  assert.equal(emptyState().cash, 0);
});
