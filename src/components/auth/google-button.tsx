'use client';
import { useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { toast } from 'sonner';
import { env } from '@/lib/env';
import { cached } from '@/lib/client-cache';
import { getSupabase } from '@/lib/supabase/client';
import { installedCode } from '@/lib/app-device';
import { errorMessage } from '@/lib/utils';

const APP_MIN = 106; // أول نسخة أندرويد تستقبل العودة من المتصفح

/** يظهر فقط بعد تفعيل Google في Supabase، فلا يرى العميل زرًا لا يعمل */
const googleOn = () => cached<boolean>('google-login', 10 * 60_000, async () => {
  const r = await fetch(`${env.supabaseUrl}/auth/v1/settings`, { headers: { apikey: env.supabaseKey } });
  if (!r.ok) throw new Error('settings');
  return !!((await r.json()) as { external?: { google?: boolean } }).external?.google;
});

export function GoogleButton({ next, seller, label = 'المتابعة بحساب Google' }: { next: string; seller?: boolean; label?: string }) {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const code = installedCode();
    if (code !== null && code < APP_MIN) return;
    googleOn().then(setOn).catch(() => {});
    // رجع من صفحة Google دون إكمال
    const back = () => { if (document.visibilityState === 'visible') setBusy(false); };
    document.addEventListener('visibilitychange', back); window.addEventListener('pageshow', back);
    return () => { document.removeEventListener('visibilitychange', back); window.removeEventListener('pageshow', back); };
  }, []);
  if (!on) return null;
  async function go() {
    setBusy(true);
    // Google يرفض الدخول داخل نافذة التطبيق، فيفتح التطبيق متصفح الهاتف ثم تعيده صفحة /auth/return
    const path = installedCode() !== null ? '/auth/return' : '/auth/callback';
    const { error } = await getSupabase().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${location.origin}${path}?next=${encodeURIComponent(next)}${seller ? '&as=seller' : ''}`, queryParams: { prompt: 'select_account' } } });
    if (error) { setBusy(false); toast.error(errorMessage(error)); }
  }
  return (
    <>
      <button type="button" onClick={go} disabled={busy} className="flex h-14 w-full items-center justify-center gap-3 rounded-2xl border border-line bg-white text-base font-bold text-ink transition hover:bg-mist active:scale-[.99] disabled:opacity-60">
        {busy && <LoaderCircle className="h-5 w-5 animate-spin" />}{label}
      </button>
      <div className="flex items-center gap-3 text-xs text-ink-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">أو بالبريد الإلكتروني</div>
    </>
  );
}
