import Link from 'next/link';
import type { Metadata } from 'next';
import { getPublicSupabase } from '@/lib/supabase/server';
import { GoRedirect } from './redirect';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'سوقي', robots: { index: false } };

/** رابط الحملة: الوجهة تأتي من القاعدة لا من الرابط، ويُتحقق من صلاحيتها عند كل فتح */
export default async function Go({ params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toLowerCase();
  const { data } = /^[a-z0-9-]{3,40}$/.test(code) ? await getPublicSupabase().rpc('campaign_open', { p_code: code }) : { data: null };
  const r = data as { state: string; target?: string; title?: string } | null;
  if (r?.state === 'ok' && r.target?.startsWith('/') && !r.target.startsWith('//')) return <GoRedirect code={code} target={r.target} />;
  return (
    <main className="container grid min-h-screen place-items-center py-16 text-center">
      <div className="tile max-w-md space-y-4 p-8">
        <h1 className="text-xl font-bold">{r?.state === 'ended' ? 'انتهى هذا العرض' : 'الرابط غير صحيح'}</h1>
        {r?.title && <p className="text-ink-soft">{r.title}</p>}
        <div className="flex flex-wrap justify-center gap-2"><Link href="/benefits" className="rounded-2xl bg-brand-500 px-5 py-3 text-sm font-bold text-white">العروض المتاحة الآن</Link><Link href="/" className="rounded-2xl bg-mist px-5 py-3 text-sm font-bold">الصفحة الرئيسية</Link></div>
      </div>
    </main>
  );
}
