import type { User } from '@supabase/supabase-js';
import type { Sb } from '@/lib/supabase/types';

/**
 * نوع الحساب كما اختاره صاحبه عند التسجيل (عميل/تاجر). للتوجيه والعرض فقط:
 * الصلاحيات تأتي من عضوية المتجر في قاعدة البيانات، وكل متجر تعتمده الإدارة. الحسابات بلا نوع تُعامل كعميل.
 */
export type AccountType = 'customer' | 'seller';
const validPlan = (p: unknown) => (typeof p === 'string' && /^(commission|\d{1,9})$/.test(p) ? p : 'commission');

export const accountData = (seller: boolean, plan?: string | null) => (seller ? { account_type: 'seller' as AccountType, seller_plan: validPlan(plan) } : { account_type: 'customer' as AccountType });
export const isSellerAccount = (u: Pick<User, 'user_metadata'> | null | undefined) => u?.user_metadata?.account_type === 'seller';
export const sellPath = (u: Pick<User, 'user_metadata'> | null | undefined) => `/sell?plan=${validPlan(u?.user_metadata?.seller_plan)}`;

/** وجهة ما بعد الدخول: التاجر الذي لم يفتح متجره بعد يذهب إلى «افتح متجرك»، ما لم يكن قاصدًا صفحة بعينها */
export async function landing(sb: Sb, next: string): Promise<string> {
  if (next !== '/' && next !== '/account') return next;
  const { data: { session } } = await sb.auth.getSession();
  if (!isSellerAccount(session?.user)) return next;
  const { data, error } = await sb.from('store_members').select('store_id').eq('user_id', session!.user.id).limit(1);
  return !error && !data.length ? sellPath(session!.user) : next;
}
