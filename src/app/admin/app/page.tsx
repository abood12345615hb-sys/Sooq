'use client';
import { useEffect, useState } from 'react';
import { Download, ExternalLink, QrCode as QrIcon, Rocket } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { loadSettings, saveSetting } from '@/lib/api/admin';
import { useQuery } from '@/hooks/use-query';
import { env } from '@/lib/env';
import { cleanLinks, linksTag, LINK_RULES, type AppInfo, type AppLinks } from '@/lib/app-links';
import { errorMessage } from '@/lib/utils';
import { PageHeader } from '@/components/dashboard/shell';
import { dateText, sizeText } from '@/components/app/download-options';
import { QrCode } from '@/components/app/qr';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/misc';

const FIELDS: { k: keyof AppLinks; l: string; ph: string; bad: string }[] = [
  { k: 'play', l: 'Google Play', ph: 'https://play.google.com/store/apps/details?id=com.suoqi.app', bad: 'انسخ رابط صفحة التطبيق من Google Play كاملًا' },
  { k: 'appstore', l: 'App Store', ph: 'https://apps.apple.com/ye/app/id0000000000', bad: 'الرابط يبدأ بـ https://apps.apple.com/' },
  { k: 'external', l: 'موقع خارجي', ph: 'https://example.com/suoqi', bad: 'الرابط يبدأ بـ https://' },
];

export default function AdminApp() {
  const sb = getSupabase();
  const [v, setV] = useState<AppLinks>({ play: '', appstore: '', external: '' }); const [notify, setNotify] = useState(true); const [busy, setBusy] = useState(false);
  const { data, loading, error, reload } = useQuery(async () => {
    const [s, r] = await Promise.all([loadSettings(sb, ['public_app_links', 'app_release_notify']), fetch('/api/app', { cache: 'no-store' }).then((x) => x.json() as Promise<AppInfo>).catch(() => null)]);
    return { links: cleanLinks(s.public_app_links), notify: s.app_release_notify !== false, release: r?.release ?? null };
  });
  useEffect(() => { if (data) { setV(data.links); setNotify(data.notify); } }, [data]);
  const wrong = (k: keyof AppLinks) => !!v[k].trim() && !LINK_RULES[k].test(v[k].trim());
  async function save() {
    setBusy(true);
    try {
      await saveSetting(sb, 'public_app_links', { play: v.play.trim(), appstore: v.appstore.trim(), external: v.external.trim() });
      await saveSetting(sb, 'app_release_notify', notify);
      toast.success('تم الحفظ، وتجدّد رمز QR'); reload();
    } catch (e) { toast.error(errorMessage(e)); }
    setBusy(false);
  }
  if (error) return <p className="card p-6 text-red-600">{error}</p>;
  if (loading && !data) return <Skeleton className="h-96" />;
  const qr = `${env.siteUrl}/get?v=${linksTag(data!.links)}`;
  const r = data!.release;

  function savePng() {
    const svg = new XMLSerializer().serializeToString(document.getElementById('app-qr')!);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = 1200;
      const x = c.getContext('2d')!; x.imageSmoothingEnabled = false; x.drawImage(img, 0, 0, 1200, 1200);
      const a = document.createElement('a'); a.download = 'suoqi-qr.png'; a.href = c.toDataURL('image/png'); a.click();
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace('<svg ', '<svg width="1200" height="1200" '))}`;
  }
  return (
    <div>
      <PageHeader title="تطبيق الجوال" subtitle="زر التنزيل يفحص المتجر أولًا، فإن لم يجد التطبيق فيه نزّل آخر نسخة أندرويد مباشرة."
        actions={<a href="/download" target="_blank" rel="noopener" className="inline-flex h-11 items-center gap-2 rounded-xl border border-line bg-white px-5 text-sm font-semibold"><ExternalLink className="h-4 w-4" /> صفحة التنزيل</a>} />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <section className="card space-y-4 p-5">
            <h2 className="font-bold">روابط المتاجر</h2>
            {FIELDS.map((f) => <Field key={f.k} label={f.l} error={wrong(f.k) ? f.bad : null}><Input dir="ltr" type="url" inputMode="url" placeholder={f.ph} value={v[f.k]} onChange={(e) => setV({ ...v, [f.k]: e.target.value })} /></Field>)}
            <label className="flex items-start gap-2 rounded-xl bg-mist p-3 text-sm"><input type="checkbox" className="mt-1" checked={notify} onChange={(e) => setNotify(e.target.checked)} /><span><b>إشعار كل المستخدمين عند صدور نسخة جديدة</b><span className="block text-xs text-ink-muted">يصل تلقائيًا خلال دقائق من نشر النسخة، مرة واحدة لكل نسخة.</span></span></label>
            <Button loading={busy} disabled={FIELDS.some((f) => wrong(f.k))} onClick={save}>حفظ</Button>
          </section>
          <section className="card flex items-center gap-4 p-5">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-600"><Rocket className="h-6 w-6" /></span>
            {r ? <div className="min-w-0"><p className="font-bold">آخر نسخة أندرويد <span dir="ltr">{r.version}</span> <Badge tone="green">منشورة</Badge></p><p className="text-sm text-ink-soft">{sizeText(r.size)} · {dateText(r.date)}</p></div>
              : <div><p className="font-bold">لم تُنشر نسخة أندرويد بعد</p><p className="text-sm text-ink-soft">تظهر هنا بعد اكتمال أول إصدار من GitHub Actions.</p></div>}
          </section>
        </div>
        <section className="card h-fit p-5 text-center">
          <h2 className="mb-4 flex items-center justify-center gap-2 font-bold"><QrIcon className="h-5 w-5 text-brand-600" /> رمز QR</h2>
          <QrCode id="app-qr" value={qr} className="mx-auto w-full max-w-[240px] rounded-2xl ring-1 ring-slate-200" />
          <p className="mt-3 text-xs leading-6 text-ink-muted">يتجدّد مع كل تعديل للروابط. الرموز التي طبعتها من قبل تبقى تعمل وتفتح الروابط الجديدة.</p>
          <Button variant="soft" className="mt-3 w-full" onClick={savePng}><Download className="h-4 w-4" /> حفظ كصورة</Button>
        </section>
      </div>
    </div>
  );
}
