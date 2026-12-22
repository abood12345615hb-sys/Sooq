import type { SupabaseClient } from '@supabase/supabase-js';

/** أقصى عدد أجهزة مصادقة للحساب الواحد (حد Supabase الافتراضي 10) */
export const MAX_AUTHENTICATORS = 10;
export type Authenticator = { id: string; status: string; friendly_name?: string; created_at: string };

/** يقبل الرمز من أي جهاز مصادقة مرتبط بالحساب: يجرّبه على كل جهاز حتى ينجح. يعيد رسالة الخطأ أو null عند النجاح */
export async function verifyAnyAuthenticator(auth: SupabaseClient['auth'], code: string): Promise<string | null> {
  const { data, error } = await auth.mfa.listFactors();
  if (error) throw error;
  if (!data.totp.length) return 'لا يوجد جهاز مصادقة مرتبط بحسابك';
  for (const f of data.totp) {
    const { error: e } = await auth.mfa.challengeAndVerify({ factorId: f.id, code });
    if (!e) return null;
    // رمز لا يخص هذا الجهاز: ننتقل إلى التالي. أي خطأ آخر (تجاوز المحاولات، الشبكة) يوقف المحاولة
    if (e.code === 'over_request_rate_limit' || e.status === 429) return 'محاولات كثيرة، انتظر دقيقة ثم حاول برمز جديد';
    if (e.code !== 'mfa_verification_failed' && !/invalid totp/i.test(e.message)) throw e;
  }
  return 'رمز التحقق غير صحيح. تأكد أنك تنسخ رمز «سوقي» الحالي من التطبيق';
}
