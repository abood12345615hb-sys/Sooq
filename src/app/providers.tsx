'use client';
import { Toaster } from 'sonner';
import { useEffect } from 'react';
import { SessionProvider, useSession } from '@/hooks/use-session';
import { useCurrencyStore } from '@/hooks/use-settings';
import { PushPrompt } from '@/components/push-prompt';
import { connectNativeApp } from '@/lib/native-app';
import { useTheme } from '@/components/ui/theme-picker';
import { RouteFeedback } from '@/components/route-feedback';

export function Providers({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  useEffect(connectNativeApp, []);
  return (
    <SessionProvider>
      <CurrencySync />
      <RouteFeedback />
      {children}
      <PushPrompt />
      <Toaster theme={theme === 'light' ? 'light' : 'dark'} position="top-center" dir="rtl" richColors closeButton toastOptions={{ style: { fontFamily: 'var(--font-readex)' } }} />
    </SessionProvider>
  );
}

/** العملة المحفوظة في الحساب تُطبَّق على الجهاز الجديد، ولا تغيّر ما اختاره المستخدم على هذا الجهاز */
function CurrencySync() {
  const { ctx } = useSession();
  const saved = ctx?.profile?.currency?.trim();
  useEffect(() => {
    try { if (saved && saved !== 'YER' && !localStorage.getItem('sawqy-currency')) useCurrencyStore.getState().setCode(saved); } catch { /* التخزين غير متاح */ }
  }, [saved]);
  return null;
}
