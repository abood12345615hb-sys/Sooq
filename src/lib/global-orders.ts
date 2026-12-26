export type GlobalStore = { id: number; name: string; domains: string[]; note: string | null; color: string };
export type GlobalOrder = {
  id: string; order_no: string; status: string; items: { url: string; qty: number; details: string | null }[]; note: string | null; address_snapshot: Record<string, string | null>;
  fx_currency: string | null; foreign_total: number | null; fx_rate: number | null; shipping_fee: number | null; service_fee: number | null; other_fee: number | null; total: number | null;
  eta_min_days: number | null; eta_max_days: number | null; quote_note: string | null; quote_expires_at: string | null; quote_expired: boolean; payment_channel: string | null; payment_ref: string | null; paid_at: string | null;
  tracking: string | null; closed_reason: string | null; refunded_at: string | null; created_at: string; store: { name: string; color: string };
  events: { status: string; note: string | null; at: string }[]; customer?: string; phone?: string; purchase_cost?: number | null;
};
/** فحص مبدئي لطيف؛ الخادم يعيد التحقق نفسه */
export function urlOk(url: string, domains: string[]) {
  try { const u = new URL(url.trim()); return u.protocol === 'https:' && !u.username && domains.some((d) => u.hostname === d || u.hostname.endsWith(`.${d}`)); } catch { return false; }
}
/** المشاركة من التطبيقات تلصق نصًا ومعه الرابط: نأخذ الرابط وحده */
export const pickUrl = (s: string) => (s.match(/https?:\/\/[^\s]+/)?.[0] ?? s).replace(/^http:/, 'https:').trim();
export const pretty = (u: string) => { try { const x = new URL(u); return x.hostname.replace(/^www\./, '') + decodeURIComponent(x.pathname).slice(0, 60); } catch { return u.slice(0, 60); } };
