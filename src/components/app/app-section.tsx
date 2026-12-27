'use client';
import { useEffect, useState } from 'react';
import { ChevronLeft, Download } from 'lucide-react';
import { FastLink as Link } from '@/components/ui/fast-link';
import { insideApp, installedCode } from '@/lib/app-device';
import { loadAppInfo } from './download-options';

/** زر تنزيل التطبيق في الملف الشخصي. داخل التطبيق يتحول إلى تحديث، ويختفي إن كانت النسخة هي الأحدث */
export function AppSection() {
  const [s, setS] = useState<{ t: string; d: string; href: string } | null>(null);
  useEffect(() => {
    const code = installedCode();
    if (code === null) { if (!insideApp()) setS({ t: 'تنزيل تطبيق سوقي', d: 'لأندرويد وآيفون، خفيف وتصلك إشعارات طلباتك', href: '/download' }); return; }
    loadAppInfo().then((i) => { if (i.release && i.release.code > code) setS({ t: `تحديث التطبيق إلى ${i.release.version}`, d: i.release.notes || 'نسخة أحدث جاهزة للتنزيل', href: '/download' }); }).catch(() => {});
  }, []);
  if (!s) return null;
  return (
    <Link href={s.href} className="group flex items-center gap-4 overflow-hidden rounded-[1.5rem] p-4 text-white transition active:scale-[.99] md:p-6" style={{ background: 'radial-gradient(60% 140% at 0% 0%, rgba(255,121,22,.55) 0%, transparent 60%), linear-gradient(120deg, #079EA5, #06383B)' }}>
      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/15"><Download className="h-7 w-7 transition group-hover:translate-y-0.5" /></span>
      <span className="min-w-0 flex-1"><b className="block text-lg">{s.t}</b><span className="block text-sm leading-6 text-white/80">{s.d}</span></span>
      <ChevronLeft className="h-6 w-6 shrink-0 text-white/70" />
    </Link>
  );
}
