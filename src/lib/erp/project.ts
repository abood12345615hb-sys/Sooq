import type { Op, OpType, State, Line, Doc } from './types.ts';
import { r2, r3 } from './money.ts';

export const emptyState = (): State => ({
  items: {}, parties: {}, stock: {}, balance: {}, docs: [], cash: 0, cashLog: [], transfers: {},
});

export function mkOp(store_id: string, device_id: string, type: OpType, payload: any, client_ts: string, id?: string): Op {
  return { id: id ?? globalThis.crypto.randomUUID(), store_id, device_id, type, payload, client_ts };
}

const row = (st: State, id: string) => (st.stock[id] ??= { qty: 0, avgCost: 0, needsCount: false });
const lineTotal = (l: Line) => r2((l.qty) * (l.price ?? 0));

/** يبني حمولة بيع مع تثبيت التكلفة (المتوسط المرجح عند لحظة البيع) */
export function buildSale(st: State, i: { party_id?: string | null; lines: Line[]; discount: number; paid: number; note?: string; doc_id?: string }) {
  const gross = r2(i.lines.reduce((a, l) => a + lineTotal(l), 0));
  const total = r2(gross - i.discount);
  const cogs = r2(i.lines.reduce((a, l) => a + l.qty * (st.stock[l.item_id]?.avgCost ?? st.items[l.item_id]?.cost ?? 0), 0));
  return { doc_id: i.doc_id ?? globalThis.crypto.randomUUID(), party_id: i.party_id ?? null, lines: i.lines, discount: r2(i.discount), total, paid: r2(i.paid), cogs, note: i.note ?? null };
}

export function buildReturn(st: State, i: { party_id?: string | null; lines: Line[]; refund: number; note?: string; doc_id?: string }) {
  const total = r2(i.lines.reduce((a, l) => a + lineTotal(l), 0));
  const cogs = r2(i.lines.reduce((a, l) => a + l.qty * (st.stock[l.item_id]?.avgCost ?? 0), 0));
  return { doc_id: i.doc_id ?? globalThis.crypto.randomUUID(), party_id: i.party_id ?? null, lines: i.lines, total, refund: r2(i.refund), cogs, note: i.note ?? null };
}

export function buildPurchase(i: { party_id?: string | null; lines: Line[]; paid: number; note?: string; doc_id?: string }) {
  const total = r2(i.lines.reduce((a, l) => a + r2(l.qty * (l.cost ?? 0)), 0));
  return { doc_id: i.doc_id ?? globalThis.crypto.randomUUID(), party_id: i.party_id ?? null, lines: i.lines, total, paid: r2(i.paid), note: i.note ?? null };
}

function addDoc(st: State, op: Op, d: Omit<Doc, 'ts' | 'currency' | 'op_id'>) {
  st.docs.push({ ...d, ts: op.client_ts, currency: 'YER', op_id: op.id });
}
function cash(st: State, op: Op, amount: number, kind: Doc['kind'], ref: string) {
  if (!amount) return;
  st.cash = r2(st.cash + amount);
  st.cashLog.push({ ts: op.client_ts, amount, kind, ref });
}
function bal(st: State, party: string | null | undefined, delta: number) {
  if (!party || !delta) return;
  st.balance[party] = r2((st.balance[party] ?? 0) + delta);
}

function apply(st: State, op: Op) {
  const p = op.payload ?? {};
  switch (op.type) {
    case 'item_upsert': {
      const cur = st.items[p.id];
      if (!cur || (p.version ?? 0) >= cur.version) st.items[p.id] = { ...cur, ...p };
      break;
    }
    case 'party_upsert': st.parties[p.id] = { ...st.parties[p.id], ...p }; break;
    case 'sale': {
      for (const l of p.lines as Line[]) {
        const r = row(st, l.item_id);
        r.qty = r3(r.qty - l.qty);
        if (r.qty < 0) r.needsCount = true;
      }
      addDoc(st, op, { id: p.doc_id, kind: 'sale', party_id: p.party_id, total: p.total, paid: p.paid, discount: p.discount, lines: p.lines, cogs: p.cogs, note: p.note });
      cash(st, op, p.paid, 'sale', p.doc_id);
      bal(st, p.party_id, r2(p.total - p.paid));
      break;
    }
    case 'sale_return': {
      for (const l of p.lines as Line[]) { const r = row(st, l.item_id); r.qty = r3(r.qty + l.qty); }
      addDoc(st, op, { id: p.doc_id, kind: 'sale_return', party_id: p.party_id, total: p.total, paid: p.refund, discount: 0, lines: p.lines, cogs: p.cogs, note: p.note });
      cash(st, op, -p.refund, 'sale_return', p.doc_id);
      bal(st, p.party_id, -r2(p.total - p.refund));
      break;
    }
    case 'purchase': {
      for (const l of p.lines as Line[]) {
        const r = row(st, l.item_id);
        const base = Math.max(r.qty, 0);
        r.avgCost = base + l.qty > 0 ? r2((base * r.avgCost + l.qty * (l.cost ?? 0)) / (base + l.qty)) : (l.cost ?? 0);
        r.qty = r3(r.qty + l.qty);
      }
      addDoc(st, op, { id: p.doc_id, kind: 'purchase', party_id: p.party_id, total: p.total, paid: p.paid, discount: 0, lines: p.lines, cogs: 0, note: p.note });
      cash(st, op, -p.paid, 'purchase', p.doc_id);
      bal(st, p.party_id, r2(p.total - p.paid));
      break;
    }
    case 'expense':
      addDoc(st, op, { id: p.doc_id, kind: 'expense', total: p.amount, paid: p.amount, discount: 0, lines: [], cogs: 0, category: p.category, note: p.note });
      cash(st, op, -p.amount, 'expense', p.doc_id);
      break;
    case 'debt_payment':
      addDoc(st, op, { id: p.doc_id, kind: 'debt_payment', party_id: p.party_id, total: p.amount, paid: p.amount, discount: 0, lines: [], cogs: 0 });
      cash(st, op, p.direction === 'in' ? p.amount : -p.amount, 'debt_payment', p.doc_id);
      bal(st, p.party_id, -p.amount);
      break;
    case 'stock_adjust': {
      const r = row(st, p.item_id);
      r.qty = r3(r.qty + p.delta);
      if (p.reason === 'count' || p.reason === 'initial') r.needsCount = r.qty < 0;
      break;
    }
    case 'transfer_out': {
      const r = row(st, p.item_id); r.qty = r3(r.qty - p.qty);
      st.transfers[op.id] = { item_id: p.item_id, qty: p.qty, dir: 'out', status: 'pending' };
      break;
    }
    case 'transfer_in': {
      const r = row(st, p.item_id); r.qty = r3(r.qty + p.qty);
      st.transfers[op.id] = { item_id: p.item_id, qty: p.qty, dir: 'in', status: 'pending' };
      break;
    }
    case 'transfer_reject': {
      const t = st.transfers[p.ref_op];
      if (!t || t.status === 'rejected') break;
      t.status = 'rejected';
      const r = row(st, t.item_id);
      r.qty = r3(t.dir === 'out' ? r.qty + t.qty : r.qty - t.qty);
      break;
    }
    case 'platform_sale':
      // دخل المنصة يُسوّى عبر التسويات؛ لا حركة نقد ولا مخزن محلي
      addDoc(st, op, { id: p.doc_id, kind: 'platform_sale', total: p.total, paid: 0, discount: 0, lines: [], cogs: 0, note: p.ref ?? null });
      break;
  }
}

/** يبني الحالة من سجل العمليات: مرتبة بوقت العميل ثم المعرّف، ومحذوفة التكرار بمعرّف العملية */
export function project(ops: Op[]): State {
  const seen = new Set<string>();
  const sorted = [...ops].sort((a, b) => (a.client_ts < b.client_ts ? -1 : a.client_ts > b.client_ts ? 1 : a.id < b.id ? -1 : 1));
  const st = emptyState();
  for (const op of sorted) {
    if (seen.has(op.id)) continue;
    seen.add(op.id);
    apply(st, op);
  }
  return st;
}
