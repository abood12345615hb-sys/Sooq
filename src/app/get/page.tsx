import type { Metadata } from 'next';
import Link from 'next/link';
import { getAppInfo } from '@/lib/app-release';
import { LogoImage } from '@/components/shop/logo';
import { NIGHT } from '@/components/app/hero';
import { DownloadOptions } from '@/components/app/download-options';

export const metadata: Metadata = { title: 'اختر جهازك', robots: { index: false } };
export const dynamic = 'force-dynamic';

/** الصفحة التي يفتحها رمز QR: خيارات أندرويد وآيفون والرابط الخارجي */
export default async function GetPage() {
  const info = await getAppInfo();
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center px-5 py-10 text-white" style={NIGHT}>
      <div className="w-full max-w-sm">
        <LogoImage height={64} light priority className="mx-auto" />
        <h1 className="mt-8 text-center text-3xl font-extrabold">نزّل سوقي</h1>
        <p className="mb-7 mt-2 text-center text-white/70">اختر جهازك ويبدأ التنزيل</p>
        <DownloadOptions info={info} dark />
        <Link href="/" className="mt-7 block text-center text-sm font-medium text-white/70 underline underline-offset-4">المتابعة في المتصفح</Link>
      </div>
    </main>
  );
}
