'use client';
import Link from 'next/link';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getSupabase } from '@/lib/supabase/client';
import { rememberCampaign } from '@/lib/campaign';

export function GoRedirect({ code, target }: { code: string; target: string }) {
  const router = useRouter();
  useEffect(() => {
    rememberCampaign(code);
    getSupabase().rpc('campaign_click', { p_code: code }).then(() => {});
    router.replace(target);
  }, [code, target, router]);
  return <main className="grid min-h-screen place-items-center"><p className="text-sm text-ink-soft">نفتح العرض… <Link href={target} className="font-bold text-brand-600 underline">اضغط هنا إن لم يفتح</Link></p></main>;
}
