'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AlertTriangle, CloudOff, Cloud, RefreshCw, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useErp } from '@/hooks/use-erp';

const TABS = [
  { href: '/merchant/erp', l: 'اليوم' }, { href: '/merchant/erp/pos', l: 'بيع سريع' }, { href: '/merchant/erp/stock', l: 'المخزن' },
  { href: '/merchant/erp/purchases', l: 'المشتريات' }, { href: '/merchant/erp/expenses', l: 'المصروفات' },
  { href: '/merchant/erp/parties', l: 'العملاء والموردون' }, { href: '/merchant/erp/reports', l: 'التقارير' },
  { href: '/merchant/erp/transfer', l: 'التحويل للمنصة' }, { href: '/merchant/erp/backup', l: 'النسخ الاحتياطي' },
];

export function ErpTabs() {
  const path = usePathname();
  return (
    <nav className="scrollbar-none mb-4 flex gap-1.5 overflow-x-auto print:hidden">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} className={cn('chip h-10', path === t.href && 'chip-on')}>{t.l}</Link>
      ))}
    </nav>
  );
}

/** شريط الحالة: اتصال، معلّق، قراءة فقط، رفض، تذكير النسخ الاحتياطي */
export function ErpBanner() {
  const e = useErp();
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); try { setLastBackup(localStorage.getItem(`sawqy-erp-backup-${e.storeId}`)); } catch { /* */ } }, [e.storeId]);
  const days = lastBackup ? Math.floor((Date.now() - Date.parse(lastBackup)) / 86400000) : null;
  return (
    <div className="mb-4 space-y-2 print:hidden">
      <div className={cn('flex flex-wrap items-center gap-3 rounded-2xl px-4 py-2.5 text-sm ring-1', e.online ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-orange-50 text-orange-800 ring-orange-200')}>
        {e.online ? <Cloud className="h-4 w-4" /> : <CloudOff className="h-4 w-4" />}
        <span className="font-bold">{e.online ? 'متصل' : 'غير متصل — كل شيء يُحفظ على جهازك ويُزامَن لاحقًا'}</span>
        {e.pending > 0 && <span>· {e.pending} عملية بانتظار المزامنة</span>}
        {e.syncing && <RefreshCw className="h-4 w-4 animate-spin" />}
        {e.online && <button className="ms-auto underline" onClick={() => e.syncNow()}>مزامنة الآن</button>}
      </div>
      {e.ready && !e.writable && (
        <div className="flex items-start gap-2 rounded-2xl bg-slate-100 px-4 py-2.5 text-sm text-slate-700 ring-1 ring-slate-200">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{e.statusStale ? 'مرّت مدة طويلة دون اتصال؛ اتصل بالإنترنت للتحقق من اشتراكك قبل متابعة التسجيل.' : !e.status ? 'يلزم الاتصال مرة واحدة على الأقل للتحقق من اشتراكك.' : 'النظام للقراءة فقط حاليًا (الميزة موقوفة أو انتهى الاشتراك). بياناتك محفوظة ويمكنك تصديرها.'}</span>
        </div>
      )}
      {e.rejections.length > 0 && (
        <div className="flex items-start gap-2 rounded-2xl bg-red-50 px-4 py-2.5 text-sm text-red-700 ring-1 ring-red-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>رفض الخادم {e.rejections.length} عملية (آخرها: {e.rejections[e.rejections.length - 1].reason}). تبقى محفوظة في سجلك المحلي؛ راجع لوحة «اليوم».</span>
        </div>
      )}
      {mounted && (days === null || days >= 7) && <p className="text-xs text-ink-muted">تذكير: صدّر نسخة احتياطية من صفحة «النسخ الاحتياطي» أسبوعيًا.</p>}
    </div>
  );
}

export const LEGAL = 'أداة تنظيمية لإدارة المحل، وليست نظامًا محاسبيًا معتمدًا ولا بديلًا عن محاسب قانوني أو الفاتورة الضريبية الرسمية.';
