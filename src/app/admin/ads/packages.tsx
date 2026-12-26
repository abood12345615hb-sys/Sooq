'use client';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { useQuery } from '@/hooks/use-query';
import { formatPrice, formatDays } from '@/lib/format';
import { errorMessage } from '@/lib/utils';
import { Table, Td } from '@/components/dashboard/widgets';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Modal } from '@/components/ui/misc';

type P = { id?: number; name: string; placement: string; target: string; social: boolean; days: number | string; price: number | string; is_active: boolean };
export function AdPackages() {
  const sb = getSupabase();
  const [e, setE] = useState<P | null>(null); const [busy, setBusy] = useState(false);
  const { data, reload } = useQuery(async () => ((await sb.from('ad_packages').select('*').neq('placement', 'search').order('price')).data ?? []) as P[]);
  async function save() {
    if (!e) return;
    setBusy(true);
    const { error } = await sb.rpc('admin_save_ad_package', { p_id: e.id ?? null, p_name: e.name, p_placement: e.target === 'store' ? 'home' : e.placement, p_target: e.target, p_social: e.social, p_days: Number(e.days), p_price: Number(e.price), p_active: e.is_active });
    setBusy(false);
    if (error) return toast.error(errorMessage(error));
    toast.success('تم الحفظ'); setE(null); reload();
  }
  return (
    <>
      <div className="mb-3 flex justify-end"><Button onClick={() => setE({ name: '', placement: 'feed', target: 'product', social: false, days: 7, price: '', is_active: true })}><Plus className="h-4 w-4" /> باقة إعلان</Button></div>
      <Table head={['الباقة', 'المكان', 'المدة', 'السعر', 'الحالة', '']} empty={!data?.length}>
        {data?.map((p) => <tr key={p.id}><Td className="font-semibold">{p.name}</Td><Td className="text-xs">{p.placement === 'home' ? `بنر ${p.target === 'store' ? 'متجر' : 'منتج'} في الرئيسية` : 'منتج بين المنتجات'}{p.social && <Badge tone="violet" className="mr-1">+ التواصل</Badge>}</Td><Td>{formatDays(Number(p.days))}</Td><Td className="font-bold">{formatPrice(p.price)}</Td><Td><Badge tone={p.is_active ? 'green' : 'gray'}>{p.is_active ? 'معروضة' : 'متوقفة'}</Badge></Td><Td><Button size="sm" variant="ghost" onClick={() => setE(p)}>تعديل</Button></Td></tr>)}
      </Table>
      <Modal open={!!e} onClose={() => setE(null)} title="باقة إعلان">
        {e && <div className="space-y-3">
          <Field label="الاسم"><Input maxLength={60} value={e.name} onChange={(x) => setE({ ...e, name: x.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="يُعلن عن"><Select value={e.target} onChange={(x) => setE({ ...e, target: x.target.value })}><option value="product">منتج</option><option value="store">متجر</option></Select></Field>
            <Field label="المكان"><Select disabled={e.target === 'store'} value={e.target === 'store' ? 'home' : e.placement} onChange={(x) => setE({ ...e, placement: x.target.value })}><option value="feed">بين المنتجات</option><option value="home">بنر في الرئيسية</option></Select></Field>
            <Field label="المدة (أيام)"><Input inputMode="numeric" value={String(e.days)} onChange={(x) => setE({ ...e, days: x.target.value.replace(/\D/g, '').slice(0, 2) })} /></Field>
            <Field label="السعر (ر.ي)"><Input inputMode="numeric" value={String(e.price)} onChange={(x) => setE({ ...e, price: x.target.value.replace(/\D/g, '') })} /></Field>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={e.social} onChange={(x) => setE({ ...e, social: x.target.checked })} /> يشمل النشر على حسابات سوقي (تنشره الإدارة يدويًا)</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={e.is_active} onChange={(x) => setE({ ...e, is_active: x.target.checked })} /> معروضة للتجار</label>
          <Button className="w-full" loading={busy} disabled={!e.name.trim() || !Number(e.days) || e.price === ''} onClick={save}>حفظ</Button>
        </div>}
      </Modal>
    </>
  );
}
