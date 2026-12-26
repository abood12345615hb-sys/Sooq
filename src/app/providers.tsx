'use client';
import { Toaster } from 'sonner';
import { SessionProvider } from '@/hooks/use-session';
import { PushPrompt } from '@/components/push-prompt';
import { useTheme } from '@/components/ui/theme-picker';
import { RouteFeedback } from '@/components/route-feedback';

export function Providers({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <SessionProvider>
      <RouteFeedback />
      {children}
      <PushPrompt />
      <Toaster theme={theme === 'light' ? 'light' : 'dark'} position="top-center" dir="rtl" richColors closeButton toastOptions={{ style: { fontFamily: 'var(--font-readex)' } }} />
    </SessionProvider>
  );
}
