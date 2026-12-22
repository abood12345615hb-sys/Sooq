'use client';
import { useEffect, useRef, useState } from 'react';
import { Download, Upload, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/hooks/use-erp';
import { exportBackup, importBackup } from '@/lib/erp/backup';
import { errorMessage } from '@/lib/utils';
import { PageHeader } from '@/components/dashboard/shell';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';

const BACKUP_KEY = (store: string) => `sawqy-erp-backup-${store}`;

export default function Backup() {
  const e = useErp();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const [last, setLast] = useState<string | null>(null);
  useEffect(() => { try { setLast(localStorage.getItem(BACKUP_KEY(e.storeId))); } catch { /* */ } }, [e.storeId]);

  async function doExport() {
    if (pw && pw !== pw2) return toast.error('كلمتا المرور غير متطابقتين');
    setBusy(true);
    try {
      const data = await exportBackup(e.storage, { password: pw || undefined });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([data as BlobPart], { type: 'application/octet-stream' }));
      a.download = `mahalli-backup-${new Date().toISOString().slice(0, 10)}${pw ? '-enc' : ''}.sqbk`;
      a.click();
      const now = new Date().toISOString(); setLast(now);
      try { localStorage.setItem(BACKUP_KEY(e.storeId), now); } catch { /* */ }
      toast.success('تم تنزيل النسخة على جهازك. احفظها في مكان آمن' + (pw ? ' ولا تنسَ كلمة المرور؛ لا يمكن استرجاعها.' : ''));
    } catch (x) { toast.error(errorMessage(x)); } finally { setBusy(false); }
  }

  async function doImport(f: File | undefined) {
    if (!f) return;
    if (mode === 'replace' && !confirm('الاستبدال يمسح بيانات هذا الجهاز ويعيدها لحالة النسخة ثم يزامن. متأكد؟')) return;
    setBusy(true);
    try {
      const r = await importBackup(e.storage, new Uint8Array(await f.arrayBuffer()), mode, { password: pw || undefined });
      await e.reload(); await e.syncNow();
      toast.success(`تم الاسترجاع (${r.added} عملية جديدة)`);
    } catch (x) { toast.error(errorMessage(x)); } finally { setBusy(false); if (file.current) file.current.value = ''; }
  }

  return (
    <>
      <PageHeader title="النسخ الاحتياطي والاسترجاع" subtitle="بياناتك على جهازك. النسخة ملف تحفظه أنت، ولا تحتفظ المنصة بنسخ احتياطية لك" />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card space-y-3 p-5">
          <h2 className="flex items-center gap-2 font-bold"><Download className="h-4 w-4" /> تصدير نسخة</h2>
          <p className="text-sm text-ink-soft">آخر نسخة: {last ? new Date(last).toLocaleString('ar-YE') : 'لم تُصدَّر بعد'}</p>
          <Field label="كلمة مرور للتشفير (اختيارية)" hint="تشفير AES-256؛ لا يمكن فتح الملف بدونها"><Input type="password" value={pw} onChange={(x) => setPw(x.target.value)} autoComplete="new-password" /></Field>
          {pw && <Field label="تأكيد كلمة المرور"><Input type="password" value={pw2} onChange={(x) => setPw2(x.target.value)} autoComplete="new-password" /></Field>}
          <Button className="w-full" loading={busy} onClick={doExport}><ShieldCheck className="h-4 w-4" /> تنزيل النسخة</Button>
        </section>
        <section className="card space-y-3 p-5">
          <h2 className="flex items-center gap-2 font-bold"><Upload className="h-4 w-4" /> استرجاع نسخة</h2>
          <Field label="طريقة الاسترجاع">
            <Select value={mode} onChange={(x) => setMode(x.target.value as 'merge' | 'replace')}>
              <option value="merge">دمج (آمن: يضيف الناقص دون تكرار)</option>
              <option value="replace">استبدال (يعيد هذا الجهاز لحالة النسخة ثم يزامن)</option>
            </Select>
          </Field>
          <Field label="كلمة المرور (إن كانت النسخة مشفّرة)"><Input type="password" value={pw} onChange={(x) => setPw(x.target.value)} autoComplete="off" /></Field>
          <input ref={file} type="file" accept=".sqbk,application/octet-stream" className="hidden" onChange={(x) => doImport(x.target.files?.[0])} />
          <Button className="w-full" variant="outline" loading={busy} disabled={!e.writable && mode === 'replace'} onClick={() => file.current?.click()}>اختيار ملف النسخة</Button>
          <p className="text-xs text-ink-muted">الاسترجاع لا يغيّر شيئًا عند الخادم؛ ما كان ناقصًا عنده يُرسَل عند المزامنة، وما فعلته أجهزة أخرى يعود إليك.</p>
        </section>
      </div>
    </>
  );
}
