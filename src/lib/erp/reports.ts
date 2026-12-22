import type { State, Item } from './types.ts';
import { r2 } from './money.ts';

export const TZ = 'Asia/Aden';
export function dayOf(ts: string, tz = TZ): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ts));
}

export function dailyCash(st: State, day: string, tz = TZ) {
  let inn = 0, out = 0;
  for (const c of st.cashLog) if (dayOf(c.ts, tz) === day) { if (c.amount > 0) inn += c.amount; else out -= c.amount; }
  return { in: r2(inn), out: r2(out), net: r2(inn - out) };
}

/** أرباح مبسطة: (مبيعات + مبيعات المنصة − مرتجعات) − تكلفة البضاعة المثبتة − المصروفات */
export function profit(st: State, from: string, to: string, tz = TZ) {
  let revenue = 0, cogs = 0, expenses = 0;
  for (const d of st.docs) {
    const day = dayOf(d.ts, tz);
    if (day < from || day > to) continue;
    if (d.kind === 'sale' || d.kind === 'platform_sale') { revenue += d.total; cogs += d.cogs; }
    else if (d.kind === 'sale_return') { revenue -= d.total; cogs -= d.cogs; }
    else if (d.kind === 'expense') expenses += d.total;
  }
  return { revenue: r2(revenue), cogs: r2(cogs), expenses: r2(expenses), profit: r2(revenue - cogs - expenses) };
}

/** أرصدة الأطراف مع العمر التقريبي (من أقدم مستند فيه جزء غير مسدَّد) */
export function debts(st: State, nowISO: string) {
  const out: { party_id: string; name: string; kind: string; balance: number; ageDays: number }[] = [];
  for (const [id, balance] of Object.entries(st.balance)) {
    if (balance <= 0) continue;
    const oldest = st.docs.find((d) => d.party_id === id && (d.kind === 'sale' || d.kind === 'purchase') && d.total > d.paid);
    const age = oldest ? Math.floor((Date.parse(nowISO) - Date.parse(oldest.ts)) / 86400000) : 0;
    const p = st.parties[id];
    out.push({ party_id: id, name: p?.name ?? '—', kind: p?.kind ?? 'customer', balance, ageDays: age });
  }
  return out.sort((a, b) => b.balance - a.balance);
}

export function lowStock(st: State): Item[] {
  return Object.values(st.items).filter((i) => !i.archived && (st.stock[i.id]?.qty ?? 0) <= i.min_qty);
}
