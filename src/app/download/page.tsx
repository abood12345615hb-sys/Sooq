import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Camera, Moon, PackageCheck, ShieldCheck, Smartphone } from 'lucide-react';
import { getAppInfo } from '@/lib/app-release';
import { LogoImage } from '@/components/shop/logo';
import { NIGHT, PhoneStage } from '@/components/app/hero';
import { DownloadOptions } from '@/components/app/download-options';
import { dateText, sizeText } from '@/lib/app-links';
import { QrCode } from '@/components/app/qr';

export const metadata: Metadata = {
  title: 'تنزيل التطبيق', description: 'نزّل تطبيق سوقي لأندرويد أو ثبّته على الآيفون: متاجر اليمن في تطبيق واحد خفيف.',
  alternates: { canonical: '/download' }, openGraph: { images: ['/icon-512.png'] },
};

const FEATURES = [
  { i: <Smartphone />, t: 'نافذة مستقلة', d: 'يفتح من شاشتك مباشرة بلا شريط متصفح ولا عنوان.', c: '#FF7916' },
  { i: <Camera />, t: 'ابحث بالصورة', d: 'صوّر المنتج ونعرض لك ما يشبهه في المتاجر.', c: '#079EA5' },
  { i: <PackageCheck />, t: 'متابعة الطلب', d: 'من تأكيد المتجر حتى باب بيتك.', c: '#7C3AED' },
  { i: <Moon />, t: 'وضعان داكنان', d: 'ليل فيروزي أو أسود هادئ، ويبقى اختيارك محفوظًا.', c: '#2563EB' },
];

export default async function DownloadPage({ searchParams }: { searchParams: Promise<{ ios?: string }> }) {
  const [info, q] = await Promise.all([getAppInfo(), searchParams]);
  const r = info.release;
  return (
    <main className="min-h-screen bg-surface">
      <section className="relative overflow-hidden text-white" style={NIGHT}>
        <div className="container relative">
          <header className="flex h-20 items-center justify-between">
            <LogoImage height={44} light priority />
            <Link href="/" className="flex h-11 items-center gap-2 rounded-2xl bg-white/10 px-4 text-sm font-medium transition hover:bg-white/20"><ArrowRight className="h-4 w-4" />تصفّح الموقع</Link>
          </header>
          <div className="grid items-center gap-8 pb-0 pt-4 lg:grid-cols-2 lg:gap-12 lg:pt-8">
            <div className="text-center lg:pb-16 lg:text-right">
              <h1 className="text-[2.6rem] font-extrabold leading-[1.2] md:text-6xl md:leading-[1.15]">السوق كله<br /><span className="text-accent-400">في جيبك</span></h1>
              <p className="mx-auto mt-4 max-w-md text-base leading-8 text-white/75 lg:mx-0 lg:text-lg">متاجر اليمن وعروضها وطلباتك في تطبيق واحد{r ? ` حجمه ${sizeText(r.size)}` : ''}.</p>
              <div className="mx-auto mt-7 max-w-md lg:mx-0"><DownloadOptions info={info} main iosOpen={q.ios === '1'} /></div>
              {r && <p className="mt-4 flex flex-wrap justify-center gap-x-3 gap-y-1 text-sm text-white/60 lg:justify-start"><span>النسخة <b dir="ltr" className="text-white">{r.version}</b></span><span aria-hidden>·</span><span>{sizeText(r.size)}</span><span aria-hidden>·</span><span>{dateText(r.date)}</span></p>}
            </div>
            <PhoneStage className="lg:max-w-[520px]" />
          </div>
        </div>
      </section>

      <div className="container space-y-14 py-12 md:space-y-20 md:py-20">
        <section id="options" className="grid items-center gap-8 md:grid-cols-[1fr_300px] md:gap-14">
          <div>
            <h2 className="mb-5 text-2xl font-bold md:text-3xl">اختر جهازك</h2>
            <DownloadOptions info={info} />
          </div>
          <div className="mx-auto w-full max-w-[300px] rounded-[32px] p-6 text-center text-white" style={NIGHT}>
            <QrCode value={info.qr} className="w-full rounded-2xl" />
            <p className="mt-4 font-bold">وجّه الكاميرا هنا</p><p className="mt-1 text-sm text-white/65">تظهر لك خيارات أندرويد وآيفون</p>
          </div>
        </section>

        <section>
          <h2 className="mb-5 text-2xl font-bold md:text-3xl">ما الذي يضيفه التطبيق؟</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f) => (
              <div key={f.t} className="tile p-5"><span className="grid h-12 w-12 place-items-center rounded-2xl text-white [&>svg]:h-6 [&>svg]:w-6" style={{ background: f.c }}>{f.i}</span><h3 className="mt-4 font-bold">{f.t}</h3><p className="mt-1 text-sm leading-7 text-ink-soft">{f.d}</p></div>
            ))}
          </div>
        </section>

        {r && (
          <section className="tile flex flex-col gap-4 p-6 sm:flex-row sm:items-start">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-emerald-600"><ShieldCheck className="h-6 w-6" /></span>
            <div className="min-w-0">
              <h2 className="font-bold">ملف أصلي وموقّع</h2>
              <p className="mt-1 text-sm leading-7 text-ink-soft">كل نسخة موقّعة بمفتاح سوقي، ولا يقبل هاتفك تحديثًا بتوقيع آخر. نزّل التطبيق من هذه الصفحة أو من المتاجر الرسمية فقط.</p>
              <details className="mt-2 text-sm"><summary className="cursor-pointer font-medium text-brand-600">بصمة الملف SHA-256</summary><code dir="ltr" className="mt-2 block break-all rounded-xl bg-mist p-3 text-left text-xs">{r.sha256}</code></details>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
