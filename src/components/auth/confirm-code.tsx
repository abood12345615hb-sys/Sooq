'use client';
import { useState } from 'react';
import { getSupabase } from '@/lib/supabase/client';
import { errorMessage } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';

/** تفعيل الحساب برمز من البريد: يُدخل العميل مباشرة حيث هو (الموقع أو التطبيق) دون فتح رابط في متصفح آخر */
export function ConfirmCode({ email, onDone }: { email: string; onDone: () => void | Promise<void> }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function verify() {
    if (busy || code.length < 6) return;
    setBusy(true); setError(null);
    try {
      const { error } = await getSupabase().auth.verifyOtp({ email: email.trim(), token: code, type: 'email' });
      if (!error) return await onDone();
      setCode('');
      setError(/expired|invalid/i.test(error.message) ? 'الرمز غير صحيح أو انتهت صلاحيته. استخدم الرمز من أحدث رسالة' : errorMessage(error));
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }
  // الأرقام العربية تُقبل أيضًا، وطول الرمز يحدده إعداد Supabase (من 6 إلى 10)
  const digits = (v: string) => v.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/\D/g, '').slice(0, 10);
  return (
    <div className="space-y-3">
      <Input inputMode="numeric" autoComplete="one-time-code" aria-label="رمز التفعيل" placeholder="رمز التفعيل" dir="ltr" value={code} onChange={(e) => setCode(digits(e.target.value))} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); verify(); } }} className="h-14 text-center text-2xl tracking-[.3em] placeholder:text-base placeholder:tracking-normal" />
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-600">{error}</p>}
      <Button type="button" className="h-14 w-full rounded-2xl text-base" loading={busy} disabled={code.length < 6} onClick={verify}>تفعيل الحساب</Button>
    </div>
  );
}
