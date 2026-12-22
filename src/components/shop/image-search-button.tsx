'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Camera, Images, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Modal } from '@/components/ui/misc';
import { prepareImage } from '@/lib/image-search';
import { useImageSearchStore } from '@/stores/image-search-store';
import { cn, errorMessage } from '@/lib/utils';

/** زر البحث بالصورة: التقاط بالكاميرا أو اختيار من المعرض ثم الانتقال إلى صفحة النتائج */
export function ImageSearchButton({ className, children }: { className?: string; children?: React.ReactNode }) {
  const router = useRouter();
  const setImage = useImageSearchStore((s) => s.setImage);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ''; // يسمح باختيار الصورة نفسها مرة أخرى
    if (!file) return;
    setBusy(true);
    try {
      setImage(await prepareImage(file));
      setOpen(false);
      router.push('/search/image');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const option = 'flex min-h-[112px] flex-col items-center justify-center gap-2 rounded-2xl border border-line bg-mist text-sm font-medium text-ink transition hover:border-brand-300 hover:bg-brand-50 disabled:opacity-60 [&>svg]:h-7 [&>svg]:w-7 [&>svg]:text-brand-600';
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="البحث بالصورة" title="البحث بالصورة"
        className={cn(children ? '' : 'grid h-9 w-10 place-items-center rounded-xl text-brand-600 transition hover:bg-brand-50', className)}>
        {children ?? <Camera className="h-5 w-5" />}
      </button>
      {/* خارج الهيدر: تأثير الضبابية فيه يحبس العناصر الثابتة داخله */}
      {mounted && createPortal(
        <Modal open={open} onClose={() => setOpen(false)} title="البحث بالصورة">
          <p className="mb-4 text-sm leading-6 text-ink-soft">صوّر المنتج وحده وبإضاءة جيدة، وسنعرض لك المنتج المطابق أو الأقرب إليه.</p>
          <div className="grid grid-cols-2 gap-3 pb-2">
            <button type="button" className={option} disabled={busy} onClick={() => camera.current?.click()}>{busy ? <Loader2 className="animate-spin" /> : <Camera />} التقط صورة</button>
            <button type="button" className={option} disabled={busy} onClick={() => gallery.current?.click()}>{busy ? <Loader2 className="animate-spin" /> : <Images />} اختر من المعرض</button>
          </div>
          <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={pick} aria-label="التقاط صورة" />
          <input ref={gallery} type="file" accept="image/*" hidden onChange={pick} aria-label="اختيار صورة" />
        </Modal>, document.body)}
    </>
  );
}
