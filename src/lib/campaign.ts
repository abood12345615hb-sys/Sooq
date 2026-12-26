import type { Sb } from '@/lib/supabase/types';

const KEY = 'sawqy-campaign';
const DAYS = 7;
/** رمز الحملة فقط، على جهاز الزائر، لسبعة أيام. لا تُرسل أي بيانات شخصية */
export function rememberCampaign(code: string) {
  try { localStorage.setItem(KEY, JSON.stringify({ code, t: Date.now() })); } catch { /* التخزين غير متاح */ }
}
export function creditCampaign(sb: Sb, order: string) {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { code: string; t: number } | null;
    if (!v) return;
    localStorage.removeItem(KEY);
    if (Date.now() - v.t < DAYS * 864e5) sb.rpc('campaign_order', { p_order: order, p_code: v.code }).then(() => {});
  } catch { /* تجاهل */ }
}
