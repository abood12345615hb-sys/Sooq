'use client';
import { useState } from 'react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { useSession } from '@/hooks/use-session';
import { errorMessage } from '@/lib/utils';

export function PrivacySection() {
  const { ctx, refresh } = useSession();
  const [busy, setBusy] = useState(false);
  const p = ctx?.profile;
  if (!p) return null;
  async function set(a: { p_personalize: boolean | null; p_marketing: boolean | null }) {
    setBusy(true);
    const { error } = await getSupabase().rpc('set_privacy', a);
    setBusy(false);
    if (error) return toast.error(errorMessage(error));
    toast.success('تم الحفظ'); refresh();
  }
  const row = (on: boolean, title: string, text: string, go: (v: boolean) => void) => (
    <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-mist p-3 text-sm"><input type="checkbox" className="mt-1 h-4 w-4 accent-brand-500" checked={on} disabled={busy} onChange={(e) => go(e.target.checked)} /><span><b className="block">{title}</b><span className="text-xs leading-5 text-ink-muted">{text}</span></span></label>
  );
  return (
    <section className="tile space-y-2 p-4 md:p-6">
      <h2 className="mb-1 text-lg font-semibold">الخصوصية والعروض</h2>
      {row(p.personalize !== false, 'ترتيب الحالات حسب اهتمامي', 'نستخدم المنتجات التي شاهدتها داخل سوقي فقط، ولا تصل هذه المعلومات للمتاجر.', (v) => set({ p_personalize: v, p_marketing: null }))}
      {row(p.marketing_ok !== false, 'إشعارات العروض', 'إيقافها لا يوقف إشعارات طلباتك.', (v) => set({ p_personalize: null, p_marketing: v }))}
    </section>
  );
}
