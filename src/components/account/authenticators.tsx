'use client';
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Plus, ShieldAlert, ShieldCheck, Smartphone, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useSession } from '@/hooks/use-session';
import { getSupabase } from '@/lib/supabase/client';
import { formatDay } from '@/lib/format';
import { MAX_AUTHENTICATORS, verifyAnyAuthenticator, type Authenticator } from '@/lib/mfa';
import { errorMessage } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Modal, Skeleton } from '@/components/ui/misc';

type Enroll = { id: string; label: string; qr: string; secret: string; uri: string };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const digits = (v: string) => v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '').slice(0, 6);

function CodeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <Input dir="ltr" inputMode="numeric" autoComplete="one-time-code" aria-label="رمز من 6 أرقام" value={value} onChange={(e) => onChange(digits(e.target.value))} className="w-40 text-center tracking-widest" />;
}

/** التحقق الثنائي بأكثر من جهاز: لكل بريد (حساب Google Authenticator) مفتاح مستقل يمكن حذفه وحده */
export function Authenticators() {
  const sb = getSupabase();
  const { user, ctx, isStaff, isMerchant, refresh } = useSession();
  const [list, setList] = useState<Authenticator[] | null>(null);
  const [stepUp, setStepUp] = useState(false); // الحساب محمي وهذه الجلسة لم تُدخل الرمز بعد
  const [label, setLabel] = useState('');
  const [enroll, setEnroll] = useState<Enroll | null>(null);
  const [adding, setAdding] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<Authenticator | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const [{ data, error }, { data: aal }] = await Promise.all([sb.auth.mfa.listFactors(), sb.auth.mfa.getAuthenticatorAssuranceLevel()]);
    if (error) { toast.error(errorMessage(error)); setList((l) => l ?? []); return; }
    setList(data.totp as Authenticator[]);
    setStepUp(data.totp.length > 0 && aal?.currentLevel !== 'aal2');
  }, [sb]);
  useEffect(() => { load(); }, [load]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try { await fn(); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }

  const confirmSession = () => run(async () => {
    const err = await verifyAnyAuthenticator(sb.auth, code);
    setCode('');
    if (err) { toast.error(err); return; }
    toast.success('تم التحقق'); await load(); await refresh();
  });

  const start = () => run(async () => {
    const name = label.trim().toLowerCase();
    if (!EMAIL.test(name)) { toast.error('اكتب بريدًا صحيحًا، مثل name@gmail.com'); return; }
    if (list?.some((f) => f.friendly_name?.toLowerCase() === name)) { toast.error('هذا البريد مرتبط من قبل. احذفه أولًا إن أردت إعادة ربطه'); return; }
    // محاولات ربط سابقة لم تكتمل
    const { data: f } = await sb.auth.mfa.listFactors();
    for (const x of f?.all.filter((y) => y.status !== 'verified') ?? []) await sb.auth.mfa.unenroll({ factorId: x.id });
    const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', issuer: 'Suoqi', friendlyName: name });
    if (error) throw error;
    setCode(''); setCopied(false);
    setEnroll({ id: data.id, label: name, qr: data.totp.qr_code, secret: data.totp.secret, uri: data.totp.uri });
  });

  const finish = () => run(async () => {
    if (!enroll) return;
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: enroll.id, code });
    if (error) { toast.error(/invalid totp/i.test(error.message) ? 'الرمز غير صحيح. انتظر الرمز التالي في التطبيق وأعد المحاولة' : errorMessage(error)); return; }
    toast.success(`تم ربط ${enroll.label}`);
    setEnroll(null); setAdding(false); setLabel(''); setCode(''); await load(); await refresh();
  });

  const cancel = () => run(async () => {
    if (enroll) await sb.auth.mfa.unenroll({ factorId: enroll.id });
    setEnroll(null); setAdding(false); setLabel(''); setCode('');
  });

  const remove = () => run(async () => {
    if (!removing) return;
    const { error } = await sb.auth.mfa.unenroll({ factorId: removing.id });
    if (error) throw error;
    toast.success('تم حذف الجهاز'); setRemoving(null);
    await sb.auth.refreshSession(); await load(); await refresh();
  });

  async function copy() {
    if (!enroll) return;
    try { await navigator.clipboard.writeText(enroll.secret); setCopied(true); toast.success('نُسخ المفتاح'); }
    catch { toast.error('تعذّر النسخ، اضغط مطولًا على المفتاح وانسخه'); }
  }

  if (!list) return <Skeleton className="h-48" />;
  const on = list.length > 0;
  const nameOf = (f: Authenticator, i: number) => (f.friendly_name && EMAIL.test(f.friendly_name) ? f.friendly_name : `جهاز مصادقة ${i + 1}`);
  // حذف آخر جهاز يقفل لوحة الإدارة على صاحبها عندما يكون التحقق إلزاميًا
  const lockLast = isStaff && !!ctx?.mfa.required && list.length === 1;
  const showAdd = !stepUp && (adding || !on) && !enroll;

  return (
    <div className="tile space-y-5 p-4 md:p-6">
      <div>
        <h1 className="mb-1 flex items-center gap-2 text-xl font-extrabold">{on ? <ShieldCheck className="h-6 w-6 text-emerald-500" /> : <ShieldAlert className="h-6 w-6 text-orange-500" />} التحقق الثنائي (2FA)</h1>
        <p className="text-sm leading-6 text-ink-soft">
          {on ? 'مفعّل. عند كل دخول يُطلب رمز، ويُقبل الرمز من أي جهاز في القائمة.' : `غير مفعّل. ننصح بتفعيله${isStaff || isMerchant ? '، وهو مهم لحسابات الإدارة وأصحاب المتاجر' : ''}.`}
        </p>
      </div>

      {stepUp && (
        <form className="space-y-3 rounded-2xl bg-orange-50 p-4 text-sm text-orange-900" onSubmit={(e) => { e.preventDefault(); if (code.length === 6) confirmSession(); }}>
          <p><b>أكّد هويتك أولًا.</b> أدخل الرمز من تطبيق المصادقة لإضافة بريد أو حذفه.</p>
          <div className="flex flex-wrap gap-2"><CodeInput value={code} onChange={setCode} /><Button type="submit" loading={busy} disabled={code.length !== 6}>تأكيد</Button></div>
        </form>
      )}

      {on && (
        <ul className="divide-y divide-line rounded-2xl border border-line">
          {list.map((f, i) => (
            <li key={f.id} className="flex items-center gap-3 p-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600"><Smartphone className="h-5 w-5" /></span>
              <span className="min-w-0 flex-1">
                <b className="block truncate text-sm" dir="auto">{nameOf(f, i)}</b>
                <span className="text-xs text-ink-muted">رُبط في {formatDay(f.created_at)}</span>
              </span>
              <button type="button" onClick={() => (lockLast ? toast.error('هذا آخر جهاز، والتحقق إلزامي للإدارة. اربط بريدًا آخر قبل حذفه') : setRemoving(f))} disabled={stepUp || busy}
                className="grid h-11 w-11 place-items-center rounded-xl text-red-600 hover:bg-red-50 disabled:opacity-40" aria-label={`حذف ${nameOf(f, i)}`}><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      )}
      {on && list.length === 1 && !stepUp && !adding && !enroll && (
        <p className="rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">لديك جهاز واحد فقط. إذا ضاع فلن تستطيع الدخول. اربط بريدًا ثانيًا كاحتياط.</p>
      )}

      {on && !stepUp && !adding && !enroll && (list.length < MAX_AUTHENTICATORS
        ? <Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> ربط بريد آخر</Button>
        : <p className="text-xs text-ink-muted">وصلت إلى الحد الأقصى ({MAX_AUTHENTICATORS} أجهزة).</p>)}

      {showAdd && (
        <form className="space-y-3 rounded-2xl bg-mist p-4" onSubmit={(e) => { e.preventDefault(); start(); }}>
          <Field label="البريد الذي ستستخدمه في تطبيق Google Authenticator" hint="اسم للتمييز في القائمة فقط، ولا نرسل إليه شيئًا. يبقى دخولك إلى سوقي ببريدك الأساسي وكلمة مرورك.">
            <Input type="email" dir="ltr" autoComplete="off" maxLength={120} placeholder={user?.email ?? 'name@gmail.com'} value={label} onChange={(e) => setLabel(e.target.value)} />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" loading={busy}>{on ? 'متابعة' : 'تفعيل التحقق الثنائي'}</Button>
            {on && <Button type="button" variant="ghost" onClick={cancel}>إلغاء</Button>}
          </div>
        </form>
      )}

      {enroll && (
        <div className="space-y-4 rounded-2xl border border-brand-200 p-4">
          <p className="text-sm font-bold">ربط <span dir="ltr">{enroll.label}</span></p>
          <ol className="space-y-5 text-sm leading-7">
            <StepItem n={1} title="افتح التطبيق على الحساب الصحيح">
              ثبّت <b>Google Authenticator</b> من متجر التطبيقات وافتحه. اضغط صورة الحساب أعلى الشاشة واختر <b dir="ltr">{enroll.label}</b>، أو أضفه إن لم يكن موجودًا.
            </StepItem>
            <StepItem n={2} title="أضف سوقي إلى التطبيق">
              <div className="mt-2 space-y-3">
                <div className="rounded-xl bg-mist p-3">
                  <b>إن كان التطبيق على هذا الهاتف:</b> انسخ المفتاح، ثم في التطبيق اضغط <b>+</b> ثم «إدخال مفتاح الإعداد». اكتب <span dir="ltr">Suoqi</span> في اسم الحساب، والصق المفتاح، واترك النوع «حسب الوقت»، ثم اضغط «إضافة».
                  <code dir="ltr" className="mt-2 block select-all break-all rounded-lg bg-white p-2.5 text-center text-xs tracking-wider ring-1 ring-line">{enroll.secret}</code>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button size="sm" onClick={copy}>{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? 'نُسخ' : 'نسخ المفتاح'}</Button>
                    <a href={enroll.uri} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-white px-3 text-sm font-medium"><ExternalLink className="h-4 w-4" /> فتح في التطبيق</a>
                  </div>
                </div>
                <div className="rounded-xl bg-mist p-3">
                  <b>إن كان على هاتف آخر:</b> اضغط <b>+</b> ثم «مسح رمز الاستجابة السريعة ضوئيًا»، ووجّه الكاميرا إلى هذا الرمز:
                  <img src={enroll.qr} alt="رمز QR للربط" className="mx-auto mt-2 h-48 w-48 rounded-2xl bg-white p-2 ring-1 ring-slate-200" />
                </div>
              </div>
            </StepItem>
            <StepItem n={3} title="أدخل الرمز الظاهر في التطبيق">
              يظهر رقم من 6 خانات باسم <span dir="ltr">Suoqi</span> ويتغيّر كل 30 ثانية.
              <form className="mt-2 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (code.length === 6) finish(); }}>
                <CodeInput value={code} onChange={setCode} />
                <Button type="submit" loading={busy} disabled={code.length !== 6}>تأكيد الربط</Button>
                <Button type="button" variant="ghost" onClick={cancel}>إلغاء</Button>
              </form>
            </StepItem>
          </ol>
          <p className="rounded-xl bg-red-50 p-3 text-xs leading-5 text-red-800">لا ترسل المفتاح أو صورة الرمز لأحد. من يملكه يستطيع توليد رموز دخولك.</p>
        </div>
      )}

      <details className="rounded-2xl bg-mist p-4 text-sm leading-7">
        <summary className="cursor-pointer font-bold">كيف أربط أكثر من بريد؟</summary>
        <ul className="mt-2 list-disc space-y-1.5 pr-5 text-ink-soft">
          <li>اضغط «ربط بريد آخر» وكرّر الخطوات لكل بريد. لكل بريد مفتاح مختلف، فلا تستخدم المفتاح نفسه مرتين.</li>
          <li>قبل كل إضافة بدّل الحساب داخل Google Authenticator من صورة الحساب أعلى الشاشة، حتى يُحفظ الرمز في البريد الصحيح.</li>
          <li>عند الدخول أدخل الرمز من أي بريد مرتبط، ولا تحتاج إلى رموزها كلها.</li>
          <li>إذا ضاع هاتف، ادخل برمز من جهاز آخر ثم احذف الجهاز الضائع من القائمة.</li>
          <li>لموظف آخر في الإدارة: الأفضل أن يكون له حساب مستقل وصلاحية خاصة من صفحة المستخدمين، بدل مشاركة حسابك.</li>
        </ul>
      </details>

      <Modal open={!!removing} onClose={() => setRemoving(null)} title="حذف جهاز المصادقة">
        <p className="mb-5 text-sm leading-6 text-ink-soft">
          لن تُقبل رموز <b className="text-ink" dir="auto">{removing && nameOf(removing, list.indexOf(removing))}</b> بعد الآن.{list.length === 1 && ' هذا آخر جهاز، لذلك سيتوقف التحقق الثنائي عن حسابك.'} احذفه أيضًا من التطبيق نفسه.
        </p>
        <div className="flex gap-2"><Button variant="danger" loading={busy} onClick={remove}>حذف</Button><Button variant="ghost" onClick={() => setRemoving(null)}>رجوع</Button></div>
      </Modal>
    </div>
  );
}

function StepItem({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-500 text-xs font-bold text-white">{n}</span>
      <div className="min-w-0 flex-1"><p className="font-bold">{title}</p>{children}</div>
    </li>
  );
}
