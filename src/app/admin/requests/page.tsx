'use client';
import { useState } from 'react';
import { FileImage } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { useQuery } from '@/hooks/use-query';
import { usePayLabel } from '@/hooks/use-settings';
import { formatDate, formatPrice } from '@/lib/format';
import { REQUEST_STATUS } from '@/lib/status';
import { errorMessage } from '@/lib/utils';
import { PageHeader } from '@/components/dashboard/shell';
import { Table, Tabs, Td } from '@/components/dashboard/widgets';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Textarea } from '@/components/ui/field';
import { Modal, Skeleton } from '@/components/ui/misc';

type R = { id: string; kind: 'plan' | 'story' | 'ad'; store: string; amount: number; channel: string; ref: string; proof: string | null; status: string; note: string | null; at: string; title: string };
const KIND = { plan: 'باقة', story: 'استوري', ad: 'إعلان' };

export default function AdminRequests() {
  const sb = getSupabase();
  const payLabel = usePayLabel();
  const [tab, setTab] = useState('submitted');
  const [rev, setRev] = useState<R | null>(null); const [note, setNote] = useState(''); const [busy, setBusy] = useState<string | null>(null); const [img, setImg] = useState<string | null>(null);
  const { data, loading, error, reload } = useQuery(async () => {
    const { data, error } = await sb.rpc('admin_store_requests', { p_status: tab });
    if (error) throw error;
    return data as R[];
  }, [tab]);
  async function open(r: R) {
    setRev(r); setNote(''); setImg(null);
    if (r.proof) { const { data } = await sb.storage.from('payment-proofs').createSignedUrl(r.proof, 300); setImg(data?.signedUrl ?? null); }
  }
  async function review(ok: boolean) {
    if (!rev) return;
    if (!ok && note.trim().length < 3) return toast.error('اكتب سبب الرفض ليصل للتاجر');
    setBusy(ok ? 'ok' : 'no');
    const { error } = await sb.rpc('admin_review_request', { p_id: rev.id, p_approve: ok, p_note: note || null });
    setBusy(null);
    if (error) return toast.error(errorMessage(error));
    toast.success(ok ? 'اعتُمد الدفع وتم التفعيل' : 'رُفض الطلب وأُبلغ التاجر'); setRev(null); reload();
  }
  return (
    <div>
      <PageHeader title="طلبات الدفع من المتاجر" subtitle="باقات واستوري وإعلانات. طابق المبلغ ورقم المرجع مع حسابك ثم اعتمد؛ يتفعّل الطلب ويُقيَّد محاسبيًا فورًا." />
      <Tabs value={tab} onChange={setTab} tabs={[{ v: 'submitted', l: 'بانتظار المراجعة' }, { v: 'approved', l: 'معتمدة' }, { v: 'rejected', l: 'مرفوضة' }, { v: 'all', l: 'الكل' }]} />
      {error ? <p className="card p-6 text-red-600">{error}</p> : loading && !data ? <Skeleton className="h-64" /> : (
        <Table head={['المتجر', 'الطلب', 'المبلغ', 'التحويل', 'التاريخ', 'الحالة', '']} empty={!data?.length}>
          {data?.map((r) => <tr key={r.id}><Td className="font-bold">{r.store}</Td><Td><Badge tone="blue">{KIND[r.kind]}</Badge><span className="block text-xs">{r.title}</span></Td><Td className="font-bold">{formatPrice(r.amount)}</Td>
            <Td className="text-xs">{payLabel(r.channel)}<span className="block" dir="ltr">{r.ref}</span></Td><Td className="text-xs">{formatDate(r.at)}</Td><Td><StatusBadge map={REQUEST_STATUS} value={r.status} />{r.note && <span className="block text-xs text-ink-muted">{r.note}</span>}</Td>
            <Td>{r.status === 'submitted' ? <Button size="sm" onClick={() => open(r)}>مراجعة</Button> : r.proof && <Button size="sm" variant="ghost" onClick={() => open(r)}><FileImage className="h-4 w-4" /> الإثبات</Button>}</Td></tr>)}
        </Table>
      )}
      <Modal open={!!rev} onClose={() => setRev(null)} title={rev ? `${rev.store} — ${rev.title}` : ''}>
        {rev && (
          <div className="space-y-4">
            <div className="space-y-1.5 rounded-xl bg-mist p-3 text-sm"><p className="flex justify-between"><span>المبلغ</span><b>{formatPrice(rev.amount)}</b></p><p className="flex justify-between"><span>الطريقة</span><b>{payLabel(rev.channel)}</b></p><p className="flex justify-between"><span>المرجع</span><b dir="ltr" className="select-all">{rev.ref}</b></p></div>
            {rev.proof ? (img ? (rev.proof.endsWith('.pdf') ? <a className="block font-bold text-brand-600 underline" href={img} target="_blank" rel="noopener noreferrer">فتح ملف الإثبات</a>
              // eslint-disable-next-line @next/next/no-img-element
              : <a href={img} target="_blank" rel="noopener noreferrer"><img src={img} alt="إثبات الدفع" className="max-h-80 w-full rounded-xl object-contain" /></a>) : <Skeleton className="h-40" />) : <p className="text-sm text-ink-muted">أرسل التاجر رقم المرجع بلا صورة.</p>}
            {rev.status === 'submitted' && <>
              <Field label="ملاحظة (مطلوبة عند الرفض)"><Textarea value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></Field>
              <div className="grid grid-cols-2 gap-2"><Button loading={busy === 'ok'} onClick={() => review(true)}>اعتماد وتفعيل</Button><Button variant="danger" loading={busy === 'no'} onClick={() => review(false)}>رفض</Button></div>
            </>}
          </div>
        )}
      </Modal>
    </div>
  );
}
