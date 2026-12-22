'use client';
import { useState } from 'react';
import { Calculator, Power } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { useQuery } from '@/hooks/use-query';
import { formatDate } from '@/lib/format';
import { errorMessage } from '@/lib/utils';
import { PageHeader } from '@/components/dashboard/shell';
import { Table, Td } from '@/components/dashboard/widgets';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Field, Input } from '@/components/ui/field';
import { Modal, Skeleton } from '@/components/ui/misc';

type Row = { store_id: string; name: string; readable: boolean; writable: boolean; grant_ends_at: string | null; grant_revoked: boolean; grant_note: string | null; ops: number; last_sync: string | null };
type Usage = { global_enabled: boolean; stores: Row[] };

export default function AdminErp() {
  const sb = getSupabase();
  const [grant, setGrant] = useState<{ row: Row; days: string; note: string } | null>(null);
  const { data, loading, reload } = useQuery(async () => {
    const { data, error } = await sb.rpc('admin_erp_usage');
    if (error) throw error;
    return data as Usage;
  }, []);

  async function run(p: PromiseLike<{ error: unknown }>, ok: string) {
    const { error } = await p;
    if (error) return toast.error(errorMessage(error));
    toast.success(ok); reload();
  }
  if (loading || !data) return <Skeleton className="h-64" />;

  return (
    <>
      <PageHeader title="«محلي» — نظام إدارة المحل" subtitle="التفعيل والمنح والاستخدام. لا يظهر لك أي محتوى مالي للتاجر، عدّادات فقط" />
      <section className="card mb-6 flex flex-wrap items-center gap-4 p-5">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-700"><Calculator className="h-6 w-6" /></span>
        <div className="min-w-[220px] flex-1">
          <h2 className="font-bold">المفتاح العام <Badge tone={data.global_enabled ? 'green' : 'red'}>{data.global_enabled ? 'مفعّل' : 'موقوف'}</Badge></h2>
          <p className="text-sm text-ink-soft">عند الإيقاف تُرفض كل عمليات الكتابة والمزامنة والتحويل لكل المتاجر، وتبقى البيانات للقراءة والتصدير. لا يُحذف شيء.</p>
        </div>
        <Button variant={data.global_enabled ? 'danger' : 'primary'} onClick={() => {
          if (data.global_enabled && !confirm('إيقاف «محلي» لكل المتاجر؟ سيصبح للقراءة فقط.')) return;
          run(sb.rpc('admin_set_erp_global', { p_enabled: !data.global_enabled }), data.global_enabled ? 'أُوقف «محلي»' : 'فُعّل «محلي»');
        }}><Power className="h-4 w-4" /> {data.global_enabled ? 'إيقاف للجميع' : 'تفعيل'}</Button>
      </section>
      <p className="mb-3 text-sm text-ink-soft">الخطط: أضف المفتاح <code dir="ltr">erp</code> إلى «المزايا» في الخطة لتشمل «محلي». المنح اليدوي أدناه للتجارب والاستثناءات.</p>
      <Table head={['المتجر', 'الحالة', 'منح يدوي', 'عمليات', 'آخر مزامنة', '']} empty={!data.stores.length}>
        {data.stores.map((r) => (
          <tr key={r.store_id}>
            <Td><b>{r.name}</b></Td>
            <Td>{r.writable ? <Badge tone="green">يعمل</Badge> : r.readable ? <Badge tone="orange">قراءة فقط</Badge> : <Badge tone="gray">غير مفعّل</Badge>}</Td>
            <Td>{r.grant_ends_at || r.grant_note ? `${r.grant_revoked ? 'ملغى · ' : ''}${r.grant_ends_at ? 'حتى ' + formatDate(r.grant_ends_at) : 'بلا انتهاء'}${r.grant_note ? ' · ' + r.grant_note : ''}` : '—'}</Td>
            <Td>{r.ops}</Td>
            <Td>{r.last_sync ? formatDate(r.last_sync) : '—'}</Td>
            <Td><div className="flex gap-1">
              <Button size="sm" variant="outline" onClick={() => setGrant({ row: r, days: '14', note: 'تجربة' })}>منح</Button>
              {(r.grant_ends_at || r.grant_note) && !r.grant_revoked && <Button size="sm" variant="danger" onClick={() => confirm('إلغاء المنح اليدوي؟') && run(sb.rpc('admin_revoke_erp', { p_store: r.store_id }), 'أُلغي المنح')}>إلغاء</Button>}
            </div></Td>
          </tr>
        ))}
      </Table>
      <Modal open={!!grant} onClose={() => setGrant(null)} title={grant ? `منح «محلي»: ${grant.row.name}` : ''}>
        {grant && <div className="space-y-3">
          <Field label="المدة بالأيام" hint="اتركه فارغًا لمنح بلا انتهاء"><Input type="number" min="1" max="3650" value={grant.days} onChange={(x) => setGrant({ ...grant, days: x.target.value })} /></Field>
          <Field label="ملاحظة"><Input value={grant.note} onChange={(x) => setGrant({ ...grant, note: x.target.value })} /></Field>
          <Button className="w-full" onClick={async () => { const g = grant; setGrant(null); await run(sb.rpc('admin_grant_erp', { p_store: g.row.store_id, p_note: g.note, p_days: g.days ? Number(g.days) : null }), 'تم المنح'); }}>تأكيد</Button>
        </div>}
      </Modal>
    </>
  );
}
