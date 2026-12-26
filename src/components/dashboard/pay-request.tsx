'use client';
import { useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { usePublicSettings } from '@/hooks/use-settings';
import { formatPrice } from '@/lib/format';
import { cn, errorMessage } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Modal } from '@/components/ui/misc';

export type PayFor = { kind: 'plan' | 'story' | 'ad'; title: string; amount: number; plan?: number; ad?: string };

/** تحويل ثم إرسال رقم المرجع وصورة الإثبات. لا يتفعّل شيء قبل اعتماد الإدارة، والسعر يحسبه الخادم */
export function PayRequest({ store, pay, onClose, onDone }: { store: string; pay: PayFor | null; onClose: () => void; onDone: () => void }) {
  const sb = getSupabase();
  const { settings } = usePublicSettings();
  const file = useRef<HTMLInputElement>(null);
  const [channel, setChannel] = useState(''); const [ref, setRef] = useState(''); const [proof, setProof] = useState<File | null>(null); const [busy, setBusy] = useState(false);
  const methods = settings.payment_methods.filter((m) => m.enabled && m.key !== 'cod');
  const m = methods.find((x) => x.key === channel);

  async function submit() {
    if (!pay) return;
    if (!channel) return toast.error('اختر طريقة التحويل');
    if (ref.trim().length < 3) return toast.error('اكتب رقم مرجع الحوالة');
    setBusy(true);
    let path: string | null = null;
    if (proof) {
      const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }[proof.type];
      if (!ext || proof.size > 5 * 1024 * 1024) { setBusy(false); return toast.error('الإثبات صورة أو PDF حتى 5MB'); }
      path = `${store}/${crypto.randomUUID()}.${ext}`;
      const up = await sb.storage.from('payment-proofs').upload(path, proof, { contentType: proof.type, upsert: false });
      if (up.error) { setBusy(false); return toast.error('تعذّر رفع الإثبات. يرفعه مالك المتجر أو مديره'); }
    }
    const { error } = await sb.rpc('merchant_submit_payment', { p_store: store, p_kind: pay.kind, p_plan: pay.plan ?? null, p_ad: pay.ad ?? null, p_channel: channel, p_ref: ref, p_proof: path, p_expected: pay.amount });
    setBusy(false);
    if (error) return toast.error(errorMessage(error));
    toast.success('وصل طلبك وسنراجعه قريبًا'); setRef(''); setProof(null); setChannel(''); onDone(); onClose();
  }
  return (
    <Modal open={!!pay} onClose={onClose} title={pay?.title ?? ''}>
      <div className="space-y-4">
        <p className="flex justify-between rounded-xl bg-mist p-3 font-bold"><span>المبلغ</span>{formatPrice(pay?.amount ?? 0)}</p>
        <div>
          <p className="label">حوّل عبر</p>
          <div className="grid grid-cols-2 gap-2">{methods.map((x) => <button key={x.key} type="button" aria-pressed={channel === x.key} onClick={() => setChannel(x.key)} className={cn('h-11 rounded-xl text-sm font-semibold ring-2', channel === x.key ? 'bg-brand-50 text-brand-700 ring-brand-500' : 'bg-white ring-slate-200')}>{x.label}</button>)}</div>
          {m && <p className="mt-2 text-sm">{m.account ? <>رقم الحساب: <b dir="ltr" className="select-all">{m.account}</b></> : <span className="text-ink-muted">اطلب رقم الحساب من إدارة سوقي قبل التحويل.</span>}</p>}
        </div>
        <Field label="رقم مرجع الحوالة"><Input dir="ltr" maxLength={120} value={ref} onChange={(e) => setRef(e.target.value)} /></Field>
        <input ref={file} type="file" hidden accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => { setProof(e.target.files?.[0] ?? null); e.target.value = ''; }} />
        {proof ? <p className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800"><span className="min-w-0 flex-1 truncate" dir="auto">{proof.name}</span><button aria-label="إزالة الإثبات" onClick={() => setProof(null)}><X className="h-4 w-4" /></button></p>
          : <Button variant="outline" className="w-full" onClick={() => file.current?.click()}><ImagePlus className="h-4 w-4" /> صورة الإثبات (اختياري)</Button>}
        <Button className="w-full" size="lg" loading={busy} onClick={submit}>إرسال للمراجعة</Button>
      </div>
    </Modal>
  );
}
