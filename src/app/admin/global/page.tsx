'use client';
import { useState } from 'react';
import { ExternalLink, Globe, MessageCircle, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { useQuery } from '@/hooks/use-query';
import { useSession } from '@/hooks/use-session';
import { formatDate, formatNumber, formatPrice } from '@/lib/format';
import { usePayLabel } from '@/hooks/use-settings';
import { GLOBAL_STATUS } from '@/lib/status';
import { supportWhatsAppLink } from '@/lib/whatsapp';
import { pretty, type GlobalOrder, type GlobalStore } from '@/lib/global-orders';
import { errorMessage } from '@/lib/utils';
import { PageHeader } from '@/components/dashboard/shell';
import { Tabs } from '@/components/dashboard/widgets';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { EmptyState, Modal, Skeleton } from '@/components/ui/misc';

type Data = { counts: Record<string, number>; refunds: number; orders: GlobalOrder[] };
type Act = { o: GlobalOrder; kind: 'quote' | 'pay' | 'next' | 'close' | 'refund' };
const NEXT: Record<string, [string, string]> = { paid: ['purchased', 'تم الشراء'], purchased: ['shipped', 'شُحن دوليًا'], shipped: ['arrived', 'وصل إلى اليمن'], arrived: ['delivered', 'سُلّم للعميل'] };
const num = (v: string) => v.replace(/[^\d.]/g, '');

export default function AdminGlobal() {
  const sb = getSupabase();
  const { isFinance, isAdmin } = useSession();
  const payLabel = usePayLabel();
  const [tab, setTab] = useState('submitted');
  const [act, setAct] = useState<Act | null>(null);
  const [f, setF] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const { data, loading, error, reload } = useQuery(async () => {
    const { data, error } = await sb.rpc('admin_global_orders', { p_status: tab === 'stores' ? 'submitted' : tab });
    if (error) throw error;
    return data as Data;
  }, [tab]);
  const cur = useQuery(async () => ((await sb.from('currencies').select('code,rate').neq('code', 'YER').order('sort')).data ?? []) as { code: string; rate: number }[]);

  function start(o: GlobalOrder, kind: Act['kind']) {
    const usd = cur.data?.find((c) => c.code === (o.fx_currency ?? 'USD')) ?? cur.data?.[0];
    setF(kind === 'quote' ? { cur: o.fx_currency ?? usd?.code ?? 'USD', foreign: String(o.foreign_total ?? ''), rate: String(o.fx_rate ?? usd?.rate ?? ''), ship: String(o.shipping_fee ?? ''), service: String(o.service_fee ?? ''), other: String(o.other_fee ?? ''), min: String(o.eta_min_days ?? 15), max: String(o.eta_max_days ?? 30), note: o.quote_note ?? '' }
      : kind === 'pay' ? { amount: String(o.total) } : kind === 'close' ? { to: o.status === 'submitted' ? 'rejected' : 'cancelled' } : {});
    setAct({ o, kind });
  }
  const total = Math.ceil((Number(f.foreign) || 0) * (Number(f.rate) || 0) + (Number(f.ship) || 0) + (Number(f.service) || 0) + (Number(f.other) || 0));
  async function save() {
    if (!act) return;
    const p_order = act.o.id;
    const [fn, args]: [string, Record<string, unknown>] = act.kind === 'quote'
      ? ['admin_global_quote', { p_order, p_currency: f.cur, p_foreign: Number(f.foreign), p_rate: Number(f.rate), p_shipping: Number(f.ship) || 0, p_service: Number(f.service) || 0, p_other: Number(f.other) || 0, p_eta_min: Number(f.min), p_eta_max: Number(f.max), p_note: f.note || null }]
      : act.kind === 'pay' ? ['admin_global_payment', { p_order, p_ref: f.ref ?? '', p_amount: Number(f.amount) }]
      : act.kind === 'refund' ? ['admin_global_refund', { p_order, p_ref: f.ref ?? '' }]
      : ['admin_global_status', { p_order, p_status: act.kind === 'close' ? f.to : NEXT[act.o.status][0], p_note: f.note || null, p_cost: f.cost ? Number(f.cost) : null, p_tracking: f.tracking || null }];
    setBusy(true);
    const { error } = await sb.rpc(fn, args);
    setBusy(false);
    if (error) return toast.error(errorMessage(error));
    toast.success('تم الحفظ وإشعار العميل'); setAct(null); reload();
  }
  const set = (k: string) => (e: { target: { value: string } }) => setF({ ...f, [k]: ['note', 'ref', 'tracking', 'cur', 'to'].includes(k) ? e.target.value : num(e.target.value) });
  const c = data?.counts ?? {};
  const TITLE = { quote: 'تسعير الطلب', pay: 'تأكيد الدفع', next: act ? NEXT[act.o.status]?.[1] ?? '' : '', close: 'إغلاق الطلب', refund: 'تسجيل إعادة المبلغ' };

  return (
    <div>
      <PageHeader title="الطلبات العالمية" subtitle="سعّر الروابط، ثم أكّد الدفع، ثم حدّث مراحل الشراء والشحن. يصل العميل إشعار بكل خطوة."
        actions={<Button variant="outline" onClick={reload}><RefreshCw className="h-4 w-4" /> تحديث</Button>} />
      <Tabs value={tab} onChange={setTab} tabs={[...['submitted', 'quoted', 'awaiting_payment', 'paid', 'purchased', 'shipped', 'arrived', 'delivered', 'cancelled', 'rejected'].map((v) => ({ v, l: GLOBAL_STATUS[v].label, n: c[v] ?? 0 })),
        { v: 'refund', l: 'مبالغ للإعادة', n: data?.refunds }, ...(isAdmin ? [{ v: 'stores', l: 'المتاجر المتاحة' }] : [])]} />
      {error ? <p className="card p-6 text-red-600">{error}</p> : tab === 'stores' ? <Stores /> : loading && !data ? <Skeleton className="h-64" /> : !data?.orders.length ? <EmptyState icon={<Globe />} title="لا توجد طلبات هنا" /> : (
        <div className="space-y-4">
          {data.orders.map((o) => {
            const wa = supportWhatsAppLink(o.phone ?? '', `مرحبًا ${o.customer ?? ''}، بخصوص طلبك ${o.order_no} على سوقي`);
            const a = o.address_snapshot;
            return (
              <div key={o.id} className="card space-y-3 p-5">
                <div className="flex flex-wrap items-center gap-2"><b dir="ltr">{o.order_no}</b><span className="font-semibold" dir="auto">{o.store.name}</span><StatusBadge map={GLOBAL_STATUS} value={o.status} /><span className="mr-auto text-xs text-ink-muted">{formatDate(o.created_at)}</span></div>
                <p className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">{o.customer} · <span dir="ltr">{o.phone}</span> · {[a.governorate, a.city, a.district].filter(Boolean).join('، ')}
                  {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-emerald-700"><MessageCircle className="h-4 w-4" /> واتساب</a>}</p>
                <ul className="space-y-1.5">{o.items.map((x, i) => (
                  <li key={i} className="flex items-center gap-2 rounded-xl bg-mist px-3 py-2 text-sm"><b>{formatNumber(x.qty)}×</b><a dir="ltr" className="min-w-0 flex-1 truncate text-right text-brand-700 underline" href={x.url} target="_blank" rel="noopener noreferrer nofollow">{pretty(x.url)}</a><span className="text-xs">{x.details}</span><ExternalLink className="h-3.5 w-3.5 shrink-0 text-ink-muted" /></li>
                ))}</ul>
                {o.note && <p className="text-sm">ملاحظة العميل: {o.note}</p>}
                {o.closed_reason && <p className="text-sm text-red-600">السبب: {o.closed_reason}</p>}
                {o.total && <p className="text-sm">السعر <b>{formatPrice(o.total)}</b> <span className="text-xs text-ink-muted">({o.foreign_total} {o.fx_currency} × {formatNumber(o.fx_rate!)})</span>{o.payment_channel && ` · ${payLabel(o.payment_channel)}`}{o.payment_ref && <> · مرجع <span dir="ltr">{o.payment_ref}</span></>}{o.purchase_cost != null && <> · كلفة الشراء {formatPrice(o.purchase_cost)}</>}{o.quote_expired && <span className="text-red-600"> · انتهت مدة السعر</span>}</p>}
                <div className="flex flex-wrap gap-2">
                  {['submitted', 'quoted'].includes(o.status) && <Button size="sm" onClick={() => start(o, 'quote')}>{o.status === 'quoted' ? 'تعديل السعر' : 'تسعير'}</Button>}
                  {o.status === 'awaiting_payment' && isFinance && <Button size="sm" onClick={() => start(o, 'pay')}>تأكيد الدفع</Button>}
                  {NEXT[o.status] && (o.status !== 'paid' || isFinance) && <Button size="sm" onClick={() => start(o, 'next')}>{NEXT[o.status][1]}</Button>}
                  {['submitted', 'quoted', 'awaiting_payment', 'paid'].includes(o.status) && <Button size="sm" variant="ghost" className="text-red-600" onClick={() => start(o, 'close')}>{o.status === 'submitted' ? 'رفض' : 'إلغاء'}</Button>}
                  {tab === 'refund' && isFinance && <Button size="sm" variant="accent" onClick={() => start(o, 'refund')}>تسجيل إعادة المبلغ</Button>}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <Modal open={!!act} onClose={() => setAct(null)} title={act ? `${TITLE[act.kind]} ${act.o.order_no}` : ''} wide={act?.kind === 'quote'}>
        {act?.kind === 'quote' && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="عملة المتجر"><Select value={f.cur} onChange={(e) => setF({ ...f, cur: e.target.value, rate: String(cur.data?.find((x) => x.code === e.target.value)?.rate ?? f.rate) })}>{(cur.data?.length ? cur.data : [{ code: 'USD' }]).map((x) => <option key={x.code}>{x.code}</option>)}</Select></Field>
            <Field label="سعر الصرف (ر.ي)"><Input inputMode="decimal" value={f.rate ?? ''} onChange={set('rate')} /></Field>
            <Field label="سعر المنتجات بعملة المتجر" className="col-span-2"><Input inputMode="decimal" value={f.foreign ?? ''} onChange={set('foreign')} /></Field>
            <Field label="الشحن والتوصيل (ر.ي)"><Input inputMode="numeric" value={f.ship ?? ''} onChange={set('ship')} /></Field>
            <Field label="رسوم الخدمة (ر.ي)"><Input inputMode="numeric" value={f.service ?? ''} onChange={set('service')} /></Field>
            <Field label="رسوم أخرى (ر.ي)" className="col-span-2"><Input inputMode="numeric" value={f.other ?? ''} onChange={set('other')} /></Field>
            <Field label="أقل مدة (أيام)"><Input inputMode="numeric" value={f.min ?? ''} onChange={set('min')} /></Field>
            <Field label="أقصى مدة (أيام)"><Input inputMode="numeric" value={f.max ?? ''} onChange={set('max')} /></Field>
            <Field label="ملاحظة تظهر للعميل" className="col-span-2"><Textarea value={f.note ?? ''} maxLength={1000} onChange={set('note')} /></Field>
            <p className="col-span-2 flex justify-between rounded-xl bg-mist p-3 font-bold"><span>الإجمالي للعميل</span>{formatPrice(total)}</p>
          </div>
        )}
        {act?.kind === 'pay' && <div className="space-y-3"><Field label="المبلغ المستلم (ر.ي)"><Input inputMode="numeric" value={f.amount ?? ''} onChange={set('amount')} /></Field><Field label="رقم مرجع الحوالة"><Input dir="ltr" maxLength={120} value={f.ref ?? ''} onChange={set('ref')} /></Field></div>}
        {act?.kind === 'refund' && <Field label={`مرجع إعادة ${formatPrice(act.o.total ?? 0)}`}><Input dir="ltr" maxLength={120} value={f.ref ?? ''} onChange={set('ref')} /></Field>}
        {act?.kind === 'next' && (
          <div className="space-y-3">
            {act.o.status === 'paid' && <Field label="كلفة الشراء الفعلية (ر.ي)" hint="داخلية ولا تظهر للعميل"><Input inputMode="numeric" value={f.cost ?? ''} onChange={set('cost')} /></Field>}
            {act.o.status === 'purchased' && <Field label="رقم التتبع (اختياري)"><Input dir="ltr" maxLength={120} value={f.tracking ?? ''} onChange={set('tracking')} /></Field>}
            <Field label="ملاحظة للعميل (اختياري)"><Textarea value={f.note ?? ''} maxLength={500} onChange={set('note')} /></Field>
          </div>
        )}
        {act?.kind === 'close' && <Field label="السبب (يصل للعميل)" hint={act.o.paid_at ? 'سيظهر المبلغ في «مبالغ للإعادة»' : undefined}><Textarea value={f.note ?? ''} maxLength={500} onChange={set('note')} /></Field>}
        <Button className="mt-4 w-full" variant={act?.kind === 'close' ? 'danger' : 'primary'} loading={busy} onClick={save}>{act?.kind === 'quote' ? 'إرسال السعر للعميل' : 'حفظ'}</Button>
      </Modal>
    </div>
  );
}

function Stores() {
  const sb = getSupabase();
  const [e, setE] = useState<{ id?: number; name: string; domains: string; note: string; sort: string; is_active: boolean } | null>(null);
  const { data, reload } = useQuery(async () => ((await sb.from('global_stores').select('*').order('sort')).data ?? []) as (GlobalStore & { sort: number; is_active: boolean })[]);
  async function save() {
    if (!e) return;
    const domains = e.domains.toLowerCase().split(/[\s,،]+/).map((d) => d.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '')).filter(Boolean);
    if (!domains.length || domains.some((d) => !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d))) return toast.error('اكتب نطاقات صحيحة مثل shein.com');
    const row = { name: e.name.trim(), domains, note: e.note.trim() || null, sort: Number(e.sort) || 0, is_active: e.is_active };
    const { error } = e.id ? await sb.from('global_stores').update(row).eq('id', e.id) : await sb.from('global_stores').insert(row);
    if (error) return toast.error(errorMessage(error));
    toast.success('تم الحفظ. يظهر للعملاء خلال ربع ساعة'); setE(null); reload();
  }
  return (
    <div className="space-y-3">
      <Button size="sm" onClick={() => setE({ name: '', domains: '', note: '', sort: String((data?.length ?? 0) + 1), is_active: true })}>إضافة متجر</Button>
      {data?.map((s) => <div key={s.id} className="card flex flex-wrap items-center gap-3 p-4"><b dir="auto">{s.name}</b><span dir="ltr" className="min-w-0 flex-1 truncate text-right text-xs text-ink-muted">{s.domains.join(', ')}</span><span className="text-xs">{s.is_active ? 'ظاهر' : 'مخفي'}</span>
        <Button size="sm" variant="ghost" onClick={() => setE({ id: s.id, name: s.name, domains: s.domains.join(', '), note: s.note ?? '', sort: String(s.sort), is_active: s.is_active })}>تعديل</Button></div>)}
      <Modal open={!!e} onClose={() => setE(null)} title="متجر عالمي">
        {e && <div className="space-y-3">
          <Field label="الاسم"><Input value={e.name} maxLength={40} onChange={(x) => setE({ ...e, name: x.target.value })} /></Field>
          <Field label="نطاقات الموقع" hint="تُقبل روابط هذه النطاقات فقط"><Input dir="ltr" value={e.domains} placeholder="shein.com" onChange={(x) => setE({ ...e, domains: x.target.value })} /></Field>
          <Field label="تعليمات للعميل"><Input value={e.note} maxLength={300} onChange={(x) => setE({ ...e, note: x.target.value })} /></Field>
          <Field label="الترتيب"><Input inputMode="numeric" value={e.sort} onChange={(x) => setE({ ...e, sort: x.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={e.is_active} onChange={(x) => setE({ ...e, is_active: x.target.checked })} /> ظاهر للعملاء</label>
        </div>}
        <Button className="mt-4 w-full" onClick={save}>حفظ</Button>
      </Modal>
    </div>
  );
}
