'use client';
import { useEffect, useState } from 'react';
import { ArrowUpLeft, Check, Download, Globe, Share, SquarePlus, X } from 'lucide-react';
import { cached } from '@/lib/client-cache';
import { device, type Device } from '@/lib/app-device';
import type { AppInfo } from '@/lib/app-links';
import { cn } from '@/lib/utils';

export const loadAppInfo = () => cached<AppInfo>('app-info', 60_000, async () => {
  const r = await fetch('/api/app');
  if (!r.ok) throw new Error('app');
  return (await r.json()) as AppInfo;
});
export function useDevice() {
  const [d, setD] = useState<Device | null>(null);
  useEffect(() => setD(device()), []);
  return d;
}
export const sizeText = (b: number) => `${(b / 1048576).toFixed(1)} ميجابايت`;
export const dateText = (d: string) => (d ? new Intl.DateTimeFormat('ar-YE-u-nu-latn', { dateStyle: 'medium', timeZone: 'Asia/Aden' }).format(new Date(d)) : '');

export function AndroidIcon({ className }: { className?: string }) {
  return <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden><path d="M7.2 5.3 6 3.3a.5.5 0 0 1 .86-.5l1.23 2.06A8.6 8.6 0 0 1 12 4c1.42 0 2.75.31 3.92.86l1.22-2.06a.5.5 0 1 1 .86.5l-1.19 2A7.6 7.6 0 0 1 20.5 12h-17A7.6 7.6 0 0 1 7.2 5.3ZM8.5 9.4a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm7 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2ZM3.5 13.5h17V18a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3v-4.500Z" /></svg>;
}
export function PhoneIcon({ className }: { className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden><rect x="6" y="2.5" width="12" height="19" rx="3" /><path d="M10 5h4" strokeLinecap="round" /></svg>;
}

type Sheet = 'ios' | 'apk' | null;

/** خيارات التنزيل الثلاثة: أندرويد وآيفون ورابط خارجي. main يعرض زر جهاز الزائر وحده */
export function DownloadOptions({ info, main, iosOpen, dark }: { info: AppInfo; main?: boolean; iosOpen?: boolean; dark?: boolean }) {
  const d = useDevice();
  const [sheet, setSheet] = useState<Sheet>(null);
  useEffect(() => { if (iosOpen) setSheet('ios'); }, [iosOpen]);
  const { links, release } = info;
  const canAndroid = !!(info.pending || links.play || release || links.external);
  const direct = !links.play && (!!release || !!info.pending);

  const android = {
    key: 'android', href: canAndroid ? '/get/android' : undefined, icon: <AndroidIcon className="h-6 w-6" />, title: 'أندرويد',
    sub: links.play ? 'من Google Play' : release ? `تنزيل مباشر · ${sizeText(release.size)}` : canAndroid ? 'من الموقع الخارجي' : 'قريبًا', cta: 'تنزيل لأندرويد', onClick: () => { if (direct) setSheet('apk'); },
  };
  const ios = {
    key: 'ios', href: links.appstore ? '/get/ios' : undefined, icon: <PhoneIcon className="h-6 w-6" />, title: 'آيفون',
    sub: links.appstore ? 'من App Store' : 'أضفه لشاشتك الرئيسية', cta: links.appstore ? 'تنزيل للآيفون' : 'تثبيت على الآيفون', onClick: () => { if (!links.appstore) setSheet('ios'); },
  };
  const ext = links.external ? { key: 'ext', href: links.external, icon: <Globe className="h-6 w-6" />, title: 'رابط خارجي', sub: new URL(links.external).hostname, cta: 'فتح الرابط', onClick: () => {} } : null;

  const big = d === 'ios' ? ios : android;
  return (
    <>
      {main ? (
        <Go o={big} className={cn('group flex h-16 w-full items-center justify-center gap-3 rounded-2xl bg-accent-500 px-6 text-lg font-bold text-white shadow-glow-orange transition hover:bg-accent-600 active:scale-[.98]', !big.href && big.key === 'android' && 'pointer-events-none opacity-60')}>
          <Download className="h-6 w-6 transition group-hover:translate-y-0.5" />{big.key === 'android' && !canAndroid ? 'تطبيق أندرويد قريبًا' : big.cta}
        </Go>
      ) : (
        <div className="grid gap-3">
          {[android, ios, ...(ext ? [ext] : [])].map((o) => {
            const off = o.key === 'android' && !canAndroid;
            const mine = o.key === d;
            return (
              <Go key={o.key} o={o} className={cn('group flex items-center gap-4 rounded-3xl p-4 text-right transition active:scale-[.99]', off && 'pointer-events-none opacity-60',
                dark ? (mine ? 'bg-white/15 ring-2 ring-accent-500' : 'bg-white/[.07] ring-1 ring-white/10 hover:bg-white/10') : mine ? 'bg-brand-50 ring-2 ring-brand-500' : 'bg-white ring-1 ring-line hover:ring-brand-300')}>
                <span className={cn('grid h-12 w-12 shrink-0 place-items-center rounded-2xl', dark ? 'bg-white/10 text-white' : 'bg-brand-500 text-white')}>{o.icon}</span>
                <span className="min-w-0 flex-1"><b className={cn('block', dark ? 'text-white' : 'text-ink')}>{o.title}{mine && <span className="mr-2 rounded-full bg-accent-500 px-2 py-0.5 text-[10px] font-semibold text-white">جهازك</span>}</b><span className={cn('block truncate text-sm', dark ? 'text-white/65' : 'text-ink-soft')}>{o.sub}</span></span>
                {o.key === 'ext' ? <ArrowUpLeft className={cn('h-5 w-5 shrink-0', dark ? 'text-white/60' : 'text-ink-muted')} /> : <Download className={cn('h-5 w-5 shrink-0', dark ? 'text-white/60' : 'text-ink-muted')} />}
              </Go>
            );
          })}
        </div>
      )}
      {sheet && <Steps kind={sheet} onClose={() => setSheet(null)} />}
    </>
  );
}

function Go({ o, className, children }: { o: { href?: string; onClick: () => void }; className: string; children: React.ReactNode }) {
  // رابط عادي لا <Link>: الخادم يحوّل مباشرة إلى المتجر أو إلى الملف فيبدأ التنزيل والصفحة مكانها
  return o.href ? <a href={o.href} onClick={o.onClick} rel="noopener" className={className}>{children}</a> : <button type="button" onClick={o.onClick} className={className}>{children}</button>;
}

const STEPS = {
  apk: { title: 'بدأ التنزيل', items: [
    { i: <Download />, t: 'افتح الملف suoqi.apk من إشعار التنزيل' },
    { i: <Check />, t: 'إن طلب الهاتف السماح بالتثبيت من المتصفح فاسمح له، وهذا مرة واحدة' },
    { i: <SquarePlus />, t: 'اضغط «تثبيت» ثم افتح سوقي من شاشتك' },
  ] },
  ios: { title: 'ثبّت سوقي على الآيفون', items: [
    { i: <Share />, t: 'اضغط زر المشاركة في متصفح Safari' },
    { i: <SquarePlus />, t: 'اختر «إضافة إلى الشاشة الرئيسية»' },
    { i: <Check />, t: 'اضغط «إضافة»، ثم افتح سوقي من شاشتك وفعّل الإشعارات' },
  ] },
};
export function Steps({ kind, onClose }: { kind: 'ios' | 'apk'; onClose: () => void }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  const s = STEPS[kind];
  return (
    <div className="animate-fade-in fixed inset-0 z-[80] flex items-end justify-center sm:items-center" onClick={onClose}>
      <div className="absolute inset-0 bg-black/60" />
      <div role="dialog" aria-modal="true" aria-label={s.title} onClick={(e) => e.stopPropagation()} className="animate-sheet-in relative w-full rounded-t-[32px] bg-white p-6 pb-[max(env(safe-area-inset-bottom),24px)] text-ink sm:max-w-md sm:rounded-[32px]">
        <div className="mb-5 flex items-center justify-between"><h3 className="text-xl font-bold">{s.title}</h3><button onClick={onClose} aria-label="إغلاق" className="grid h-10 w-10 place-items-center rounded-full bg-mist"><X className="h-5 w-5" /></button></div>
        <ol className="space-y-3">{s.items.map((x, i) => <li key={i} className="flex items-center gap-4 rounded-2xl bg-mist p-3.5"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-500 text-white [&>svg]:h-5 [&>svg]:w-5">{x.i}</span><span className="text-sm font-medium leading-6">{x.t}</span></li>)}</ol>
        {kind === 'apk' && <p className="mt-4 text-center text-sm text-ink-soft">لم يبدأ التنزيل؟ <a href="/get/android?file" className="font-bold text-brand-600 underline">اضغط هنا</a></p>}
      </div>
    </div>
  );
}
