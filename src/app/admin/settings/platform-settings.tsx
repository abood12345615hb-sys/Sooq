'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Banknote, Coins, Percent, Plus, ShieldCheck, Trash2, Truck, Store as StoreIcon } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { useQuery } from '@/hooks/use-query';
import { loadSettings, saveSetting } from '@/lib/api/admin';
import type { PaymentMethod } from '@/lib/types';
import { formatNumber } from '@/lib/format';
import { errorMessage } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/misc';

const KEYS = ['public_payment_methods', 'public_whatsapp_number', 'public_support_phone', 'payment_window_minutes', 'cod_max_amount', 'public_cod_governorates', 'public_hub_enabled',
  'public_pickup_enabled', 'public_pickup_fee', 'hub_allow_partial', 'batch_cycle_minutes', 'merchant_sla_hours', 'settlement_hold_days', 'admin_mfa_required', 'commission_base', 'public_merchant_signup'];
const NUMS: [string, string, string][] = [
  ['payment_window_minutes', 'مهلة الدفع المسبق (دقائق)', 'يُلغى الطلب غير المدفوع تلقائيًا بعدها ويُعاد المخزون'],
  ['cod_max_amount', 'أقصى مبلغ للدفع عند الاستلام (0 = بلا حد)', ''],
  ['public_pickup_fee', 'رسوم الاستلام من نقطة', ''],
  ['batch_cycle_minutes', 'دورة إغلاق دفعات التجار تلقائيًا (دقائق، 0 = يدوي)', ''],
  ['merchant_sla_hours', 'مهلة قبول الطلب لدى التاجر (ساعات)', 'تذكير تلقائي وتنبيه في غرفة العمليات'],
  ['settlement_hold_days', 'فترة حجز المستحقات قبل التسوية (أيام)', ''],
];

type Cur = { code: string; name_ar: string; symbol: string; rate: number; decimals: number; is_active: boolean };

export function PlatformSettings() {
  const sb = getSupabase();
  const { data, loading, reload } = useQuery(() => loadSettings(sb, KEYS));
  const [v, setV] = useState<Record<string, unknown> | null>(null);
  const govs = useQuery(async () => ((await sb.from('governorates').select('id,name_ar').order('sort')).data ?? []) as { id: number; name_ar: string }[]);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => { if (data && !v) setV(data); }, [data, v]);

  async function save(keys: string[], label: string) {
    if (!v) return;
    setBusy(label);
    try {
      for (const k of keys) await saveSetting(sb, k, v[k]);
      toast.success('تم الحفظ'); reload();
    } catch (e) { toast.error(errorMessage(e)); }
    setBusy(null);
  }
  if (loading || !v) return <Skeleton className="h-64" />;
  const methods = (v.public_payment_methods as PaymentMethod[]) ?? [];
  const codGovs = Array.isArray(v.public_cod_governorates) ? (v.public_cod_governorates as number[]) : null; // null = كل المحافظات
  const setM = (i: number, patch: Partial<PaymentMethod>) => setV({ ...v, public_payment_methods: methods.map((m, j) => (j === i ? { ...m, ...patch } : m)) });
  // المفتاح داخلي وثابت؛ الاسم يتغيّر متى شئت
  const addM = () => {
    const key = 'w_' + Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => String.fromCharCode(97 + (n % 26))).join('');
    setV({ ...v, public_payment_methods: [...methods, { key, label: '', account: '', enabled: true }] });
  };
  const removeM = (i: number) => {
    const m = methods[i];
    if (m.label && !confirm(`حذف «${m.label}»؟ لن تظهر للعملاء بعد الحفظ، ويبقى اسمها في الطلبات السابقة.`)) return;
    const saved = (data?.public_payment_methods as PaymentMethod[] | undefined)?.some((x) => x.key === m.key);
    setV({ ...v, public_payment_methods: saved ? methods.map((x, j) => (j === i ? { ...x, enabled: false, deleted: true } : x)) : methods.filter((_, j) => j !== i) });
  };
  const bool = (k: string, l: string, hint?: string) => (
    <label className="flex items-start gap-2 rounded-xl bg-mist p-3 text-sm"><input type="checkbox" className="mt-1" checked={v[k] === true} onChange={(e) => setV({ ...v, [k]: e.target.checked })} />
      <span><b>{l}</b>{hint && <span className="block text-xs text-ink-muted">{hint}</span>}</span></label>
  );

  return (
    <div className="space-y-6">
      <section className="card space-y-4 p-5">
        <h2 className="flex items-center gap-2 font-bold"><Banknote className="h-5 w-5 text-brand-600" /> الدفع عبر واتساب</h2>
        <p className="text-xs text-ink-muted">لا توجد بوابة دفع: يختار العميل الطريقة، ثم يُحوَّل إلى واتساب برسالة جاهزة لإرسال إثبات التحويل، وتؤكد الإدارة الدفع من «تأكيد المدفوعات».</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="رقم واتساب استقبال المدفوعات" hint="بالصيغة الدولية أو المحلية، مثال 967771234567"><Input dir="ltr" value={String(v.public_whatsapp_number ?? '')} onChange={(e) => setV({ ...v, public_whatsapp_number: e.target.value.replace(/[^\d+]/g, '') })} /></Field>
          <Field label="رقم خدمة العملاء"><Input dir="ltr" value={String(v.public_support_phone ?? '')} onChange={(e) => setV({ ...v, public_support_phone: e.target.value.replace(/[^\d+ ]/g, '') })} /></Field>
        </div>
        <div className="space-y-2">
          {methods.map((m, i) => (m.deleted ? null : (
            <div key={m.key} className="grid grid-cols-[1fr_auto] items-center gap-2 rounded-xl bg-mist p-3 sm:grid-cols-[110px_1fr_1.4fr_44px]">
              <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={m.enabled} onChange={(e) => setM(i, { enabled: e.target.checked })} /> {m.enabled ? 'مفعّلة' : 'متوقفة'}</label>
              <Input aria-label="اسم الطريقة" placeholder="اسم المحفظة أو البنك" className="col-span-2 row-start-2 h-10 sm:col-span-1 sm:row-start-auto" value={m.label} onChange={(e) => setM(i, { label: e.target.value.slice(0, 40) })} />
              {m.key !== 'cod' ? <Input aria-label="رقم الحساب" className="col-span-2 row-start-3 h-10 sm:col-span-1 sm:row-start-auto" dir="ltr" placeholder="رقم الحساب / المحفظة الذي يحوّل إليه العميل" value={m.account ?? ''} onChange={(e) => setM(i, { account: e.target.value.slice(0, 80) })} /> : <span className="col-span-2 text-xs text-ink-muted sm:col-span-1">نقدًا للمندوب</span>}
              {m.key !== 'cod' && <button type="button" aria-label={`حذف ${m.label}`} onClick={() => removeM(i)} className="col-start-2 row-start-1 grid h-10 w-10 place-items-center rounded-xl text-red-600 hover:bg-red-50 sm:col-start-auto sm:row-start-auto"><Trash2 className="h-4 w-4" /></button>}
            </div>
          )))}
          <Button variant="outline" onClick={addM}><Plus className="h-4 w-4" /> محفظة أو حساب جديد</Button>
        </div>
        <div className="rounded-xl bg-mist p-3">
          <p className="text-sm font-bold">المحافظات المتاح فيها الدفع عند الاستلام</p>
          <p className="mb-2 text-xs text-ink-muted">يُحدَّد من عنوان العميل، ولا يُقبل خارجها. الحد الأعلى للمبلغ (شامل التوصيل) في إعدادات التشغيل أدناه.</p>
          <div className="flex flex-wrap gap-2">
            {govs.data?.map((g) => {
              const on = !codGovs || codGovs.includes(g.id);
              return (
                <label key={g.id} className="flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs ring-1 ring-slate-200">
                  <input type="checkbox" checked={on} onChange={(e) => {
                    const cur = codGovs ?? govs.data!.map((x) => x.id);
                    setV({ ...v, public_cod_governorates: e.target.checked ? [...cur, g.id] : cur.filter((x) => x !== g.id) });
                  }} /> {g.name_ar}
                </label>
              );
            })}
          </div>
        </div>
        <Button loading={busy === 'pay'} onClick={() => {
          if (methods.some((m) => !m.deleted && m.label.trim().length < 2)) return toast.error('اكتب اسم كل محفظة');
          if (!methods.some((m) => m.enabled)) return toast.error('فعّل طريقة دفع واحدة على الأقل');
          save(['public_payment_methods', 'public_whatsapp_number', 'public_support_phone', 'payment_window_minutes', 'cod_max_amount', 'public_cod_governorates'], 'pay');
        }}>حفظ إعدادات الدفع</Button>
      </section>

      <section className="card space-y-4 p-5">
        <h2 className="flex items-center gap-2 font-bold"><Truck className="h-5 w-5 text-brand-600" /> التشغيل والتوصيل</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {bool('public_hub_enabled', 'التوصيل عبر مركز سوقي (طرد موحد)', 'تُجمع شحنات المتاجر في المركز وتُرسل للعميل في طرد واحد وشحن واحد')}
          {bool('public_pickup_enabled', 'الاستلام من نقاط سوقي', 'أضف النقاط من صفحة اللوجستيات')}
          {bool('hub_allow_partial', 'السماح بتغليف جزئي', 'إرسال الطرد قبل وصول كل الشحنات')}
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {NUMS.map(([k, l, h]) => <Field key={k} label={l} hint={h || undefined}><Input inputMode="numeric" value={String(v[k] ?? 0)} onChange={(e) => setV({ ...v, [k]: Number(e.target.value.replace(/\D/g, '')) || 0 })} /></Field>)}
        </div>
        <Button loading={busy === 'ops'} onClick={() => save(['public_hub_enabled', 'public_pickup_enabled', 'hub_allow_partial', 'public_pickup_fee', 'batch_cycle_minutes', 'merchant_sla_hours', 'settlement_hold_days', 'payment_window_minutes', 'cod_max_amount'], 'ops')}>حفظ إعدادات التشغيل</Button>
      </section>

      <section className="card space-y-3 p-5">
        <h2 className="flex items-center gap-2 font-bold"><Percent className="h-5 w-5 text-brand-600" /> أساس العمولة</h2>
        <p className="text-xs text-ink-muted">عندما يخفّض التاجر سعر منتجه بنفسه. أكواد الخصم لا تنقص العمولة في الحالتين. يسري على الطلبات الجديدة فقط.</p>
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="أساس العمولة">
          {([['discounted', 'على السعر المخفّض', 9000], ['original', 'على السعر الأصلي', 10000]] as const).map(([k, l, b]) => {
            const on = (v.commission_base === 'original' ? 'original' : 'discounted') === k;
            return <button key={k} type="button" role="radio" aria-checked={on} onClick={() => setV({ ...v, commission_base: k })} className={`rounded-xl p-3 text-right text-sm ring-2 ${on ? 'bg-brand-50 ring-brand-500' : 'ring-slate-200'}`}>
              <b className="block">{l}</b><span className="text-xs text-ink-muted">منتج 10,000 خُفّض إلى 9,000 بعمولة 10%: العمولة {formatNumber(b / 10)} ر.ي</span></button>;
          })}
        </div>
        <Button loading={busy === 'com'} onClick={() => save(['commission_base'], 'com')}>حفظ أساس العمولة</Button>
      </section>

      <MerchantSignup value={v.public_merchant_signup} onChange={(x) => setV({ ...v, public_merchant_signup: x })} busy={busy === 'join'} onSave={() => save(['public_merchant_signup'], 'join')} />

      <section className="card space-y-3 p-5">
        <h2 className="flex items-center gap-2 font-bold"><ShieldCheck className="h-5 w-5 text-brand-600" /> الأمان</h2>
        {bool('admin_mfa_required', 'إلزام التحقق الثنائي لكل حسابات الإدارة', 'لن تعمل أي صلاحية إدارية دون رمز التطبيق. فعّله لحسابك أولًا.')}
        <div className="flex flex-wrap items-center gap-3">
          <Button loading={busy === 'sec'} onClick={() => save(['admin_mfa_required'], 'sec')}>حفظ</Button>
          <Link href="/account/security" className="text-sm font-bold text-brand-600 underline">إدارة أجهزة المصادقة وربط أكثر من بريد</Link>
        </div>
      </section>

      <Currencies />
    </div>
  );
}

function Currencies() {
  const sb = getSupabase();
  const { data, reload } = useQuery(async () => ((await sb.from('currencies').select('code,name_ar,symbol,rate,decimals,is_active').order('sort')).data ?? []) as Cur[]);
  const [rows, setRows] = useState<Record<string, Cur>>({});
  async function save(c: Cur) {
    const { error } = await sb.rpc('admin_upsert_currency', { p_code: c.code, p_name: c.name_ar, p_symbol: c.symbol, p_rate: Number(c.rate), p_decimals: Number(c.decimals), p_active: c.is_active });
    if (error) return toast.error(errorMessage(error));
    toast.success('تم'); const r = { ...rows }; delete r[c.code]; setRows(r); reload();
  }
  return (
    <section className="card space-y-3 p-5">
      <h2 className="flex items-center gap-2 font-bold"><Coins className="h-5 w-5 text-brand-600" /> العملات وأسعار الصرف</h2>
      <p className="text-xs text-ink-muted">الأسعار مخزّنة بالريال اليمني. السعر = كم ريال يمني تساوي وحدة واحدة. حدّث السعر قبل تفعيل العملة.</p>
      <div className="space-y-2">
        {data?.map((c0) => {
          const c = rows[c0.code] ?? c0;
          const set = (p: Partial<Cur>) => setRows({ ...rows, [c.code]: { ...c, ...p } });
          return (
            <div key={c.code} className="grid items-center gap-2 rounded-xl bg-mist p-3 sm:grid-cols-[60px_1fr_80px_120px_auto_auto]">
              <b dir="ltr">{c.code}</b>
              <Input className="h-10" value={c.name_ar} onChange={(e) => set({ name_ar: e.target.value })} />
              <Input className="h-10" value={c.symbol} onChange={(e) => set({ symbol: e.target.value })} />
              <Input className="h-10" inputMode="decimal" disabled={c.code === 'YER'} value={String(c.rate)} onChange={(e) => set({ rate: e.target.value.replace(/[^\d.]/g, '') as unknown as number })} />
              <label className="flex items-center gap-1 text-sm"><input type="checkbox" disabled={c.code === 'YER'} checked={c.is_active} onChange={(e) => set({ is_active: e.target.checked })} /> مفعّلة</label>
              {rows[c.code] ? <Button size="sm" onClick={() => save(c)}>حفظ</Button> : <span />}
            </div>
          );
        })}
      </div>
    </section>
  );
}

type Join = { commission: boolean; plans: boolean; rate: number };
/** ما يراه من ينشئ حساب تاجر: العمولة أو الباقات أو كلاهما */
function MerchantSignup({ value, onChange, onSave, busy }: { value: unknown; onChange: (v: Join) => void; onSave: () => void; busy: boolean }) {
  const j: Join = { commission: true, plans: true, rate: 10, ...((value ?? {}) as Partial<Join>) };
  const [rate, setRate] = useState(String(j.rate));
  const bad = rate === '' || Number(rate) > 50;
  return (
    <section className="card space-y-3 p-5">
      <h2 className="flex items-center gap-2 font-bold"><StoreIcon className="h-5 w-5 text-brand-600" /> انضمام التجار</h2>
      <p className="text-xs text-ink-muted">الخيارات التي تظهر في صفحة إنشاء حساب تاجر. الباقات تُضاف من «المالية ← باقات الاشتراك»، ولا تظهر الباقة المتوقفة.</p>
      {([['commission', 'الانضمام بالعمولة'], ['plans', 'الانضمام بباقة اشتراك']] as const).map(([k, l]) => <label key={k} className="flex items-center gap-2 rounded-xl bg-mist p-3 text-sm font-medium"><input type="checkbox" checked={j[k]} onChange={(e) => onChange({ ...j, [k]: e.target.checked })} /> {l}</label>)}
      <Field label="عمولة المتجر الجديد %" hint="تسري على من ينضم بعد الحفظ، وعلى الباقة التي لا تحدد عمولة" error={bad ? 'بين 0 و50' : null}><Input inputMode="decimal" value={rate} onChange={(e) => { const r = e.target.value.replace(/[^\d.]/g, '').slice(0, 5); setRate(r); if (r !== '' && Number(r) <= 50) onChange({ ...j, rate: Number(r) }); }} /></Field>
      <Button loading={busy} disabled={bad || (!j.commission && !j.plans)} onClick={onSave}>حفظ خيارات الانضمام</Button>
      {!j.commission && !j.plans && <p className="text-xs text-red-600">فعّل خيارًا واحدًا على الأقل.</p>}
    </section>
  );
}
