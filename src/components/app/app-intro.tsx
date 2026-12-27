'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { appInstalled, insideApp, installedCode } from '@/lib/app-device';
import { env } from '@/lib/env';
import { sizeText, type AppInfo } from '@/lib/app-links';
import { usePath } from '@/hooks/use-path';
import { LogoImage } from '@/components/shop/logo';
import { DownloadOptions, loadAppInfo } from './download-options';
import { NIGHT, PhoneStage } from './hero';
import { QrCode } from './qr';

const UPD = 'sawqy-app-update';
let asked = false; // مرة عند كل فتح للموقع، لا عند كل عودة إلى الرئيسية أثناء التصفح

/** شاشة التطبيق عند فتح الموقع، وبطاقة «تحديث جديد» داخل التطبيق نفسه */
export function AppIntro() {
  const path = usePath();
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [mode, setMode] = useState<'intro' | 'update' | null>(null);

  useEffect(() => {
    if (path !== '/' || asked) return;
    const code = installedCode();
    if (code === null && insideApp()) return;
    let live = true;
    (async () => {
      if (code === null) {
        if (await appInstalled()) { asked = true; return; }
        if (!live) return;
        // تظهر فورًا ولا تنتظر الشبكة؛ الحجم ورقم النسخة يُكمَلان عند وصولهما
        asked = true;
        document.body.dataset.intro = '1';
        setInfo({ links: { play: '', appstore: '', external: '' }, release: null, qr: `${env.siteUrl}/get`, pending: true }); setMode('intro');
        loadAppInfo().then(setInfo).catch(() => {});
        return;
      }
      const i = await loadAppInfo();
      let skip = 0;
      try { skip = Number(sessionStorage.getItem(UPD)) || 0; } catch { /* لا شيء */ }
      if (!live || !i.release || i.release.code <= code || skip >= i.release.code) return;
      setInfo(i); setMode('update');
    })().catch(() => {});
    return () => { live = false; };
  }, [path]);

  useEffect(() => {
    if (mode !== 'intro') return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', k);
    return () => { document.body.style.overflow = ''; window.removeEventListener('keydown', k); };
  }, [mode]);

  function close() {
    delete document.body.dataset.intro;
    setMode(null);
  }
  if (!info || !mode || path !== '/') return null;

  if (mode === 'update') {
    const r = info.release!;
    return (
      <div role="dialog" aria-label="تحديث جديد" className="animate-slide-up fixed inset-x-3 bottom-24 z-[60] mx-auto max-w-md rounded-3xl p-4 text-white shadow-lift" style={NIGHT}>
        <div className="flex items-center gap-3">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accent-500"><Sparkles className="h-6 w-6" /></span>
          <p className="min-w-0 flex-1 text-sm"><b className="block text-base">تحديث جديد <span dir="ltr">{r.version}</span></b><span className="line-clamp-2 text-white/70">{r.notes || 'نسخة أحدث من تطبيق سوقي جاهزة'}</span></p>
          <a href="/get/android" className="shrink-0 rounded-2xl bg-white px-4 py-2.5 text-sm font-bold text-[#0D2B2C]">تحديث</a>
          <button aria-label="لاحقًا" onClick={() => { try { sessionStorage.setItem(UPD, String(r.code)); } catch { /* لا شيء */ } setMode(null); }} className="shrink-0 text-white/60"><X className="h-5 w-5" /></button>
        </div>
      </div>
    );
  }
  return (
    <div role="dialog" aria-modal="true" aria-label="تطبيق سوقي" className="animate-fade-in fixed inset-0 z-[65] overflow-y-auto overscroll-contain text-white" style={NIGHT}>
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-5xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-[max(env(safe-area-inset-top),16px)] lg:justify-center">
        <div className="flex items-center justify-between lg:absolute lg:inset-x-10 lg:top-8">
          <LogoImage height={40} light />
          <button onClick={close} aria-label="إغلاق" className="grid h-11 w-11 place-items-center rounded-full bg-white/10 transition hover:bg-white/20"><X className="h-5 w-5" /></button>
        </div>
        <div className="flex flex-1 flex-col justify-between gap-5 pt-4 lg:grid lg:flex-none lg:grid-cols-2 lg:items-center lg:gap-14">
          <PhoneStage className="max-w-[min(420px,48dvh)] lg:order-2 lg:max-w-[480px]" />
          <div className="text-center lg:text-right">
            <h2 className="text-4xl font-extrabold leading-tight lg:text-6xl lg:leading-[1.25]">السوق كله <span className="text-accent-400">في جيبك</span></h2>
            <p className="mx-auto mt-3 max-w-sm leading-7 text-white/75 lg:mx-0 lg:text-lg">افتحه بلمسة من شاشتك، وتصلك أخبار طلبك أولًا بأول{info.release ? `. حجمه ${sizeText(info.release.size)} فقط` : ''}.</p>
            <div className="mx-auto mt-6 flex max-w-sm items-center gap-5 lg:mx-0 lg:max-w-md">
              <div className="flex-1"><DownloadOptions info={info} main /></div>
              <QrCode value={info.qr} className="hidden w-36 shrink-0 rounded-2xl lg:block" />
            </div>
            <div className="mt-4 flex items-center justify-center gap-6 text-sm font-medium text-white/75 lg:justify-start"><Link href="/download" onClick={close} className="py-2 underline underline-offset-4">خيارات أخرى</Link><button onClick={close} className="py-2 underline underline-offset-4">المتابعة في المتصفح</button></div>
          </div>
        </div>
      </div>
    </div>
  );
}
