'use client';
import Link from 'next/link';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, MailCheck, ShoppingBag, Store } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { registerSchema, firstError } from '@/lib/validation';
import { authRedirect, cn, errorMessage, safeNext } from '@/lib/utils';
import { SellerPlans } from '@/components/auth/seller-plans';
import { ConfirmCode } from '@/components/auth/confirm-code';
import { accountData } from '@/lib/account-type';
import { GoogleButton } from '@/components/auth/google-button';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';

function RegisterForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [seller, setSeller] = useState(params.get('type') === 'seller');
  const [step, setStep] = useState<'plan' | 'account'>('plan');
  const [plan, setPlan] = useState('');
  // التاجر ينتقل بعد التفعيل إلى بيانات متجره ومعه ما اختاره
  const next = seller ? `/sell?plan=${plan || 'commission'}` : safeNext(params.get('next'));
  const [form, setForm] = useState({ full_name: '', email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const checking = useRef(false);

  /** من أعاد التسجيل قبل التفعيل بنوع آخر يبقى له النوع الأول في Supabase، فنعتمد آخر اختيار */
  const syncType = useCallback(async () => {
    const sb = getSupabase(), want = accountData(seller, plan);
    const { data: { session } } = await sb.auth.getSession();
    const has = session?.user.user_metadata ?? {};
    if (session && Object.entries(want).some(([k, v]) => has[k] !== v)) await sb.auth.updateUser({ data: want });
  }, [seller, plan]);

  /** رابط التفعيل قد يُفتح في متصفح آخر (خصوصًا من داخل التطبيق)، فندخل هنا بعد التفعيل دون كتابة البيانات ثانية */
  const enter = useCallback(async (quiet: boolean) => {
    if (checking.current) return;
    checking.current = true; if (!quiet) setLoading(true);
    try {
      const { error } = await getSupabase().auth.signInWithPassword({ email: form.email.trim(), password: form.password });
      if (!error) { await syncType(); toast.success('تم تفعيل حسابك، أهلًا بك'); router.replace(next); router.refresh(); return; }
      if (!quiet) toast.error(/not confirmed/i.test(error.message) ? 'لم يُفعَّل الحساب بعد. أكمل التفعيل من بريدك أولًا' : errorMessage(error));
    } catch (e) { if (!quiet) toast.error(errorMessage(e)); }
    finally { checking.current = false; setLoading(false); }
  }, [form.email, form.password, next, router, syncType]);
  useEffect(() => {
    if (!sent) return;
    let last = 0;
    const back = () => { if (document.visibilityState === 'visible' && Date.now() - last > 8000) { last = Date.now(); enter(true); } };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [sent, enter]);
  /**
   * من سجّل سابقًا ولم يفعّل ثم أعاد التسجيل تبقى له كلمة المرور الأولى في Supabase.
   * الرمز أثبت أن البريد له، فنعتمد آخر كلمة كتبها. إن كانت نفسها يعيد الخادم same_password وهو المعتاد.
   */
  async function confirmed() {
    await syncType();
    const { error } = await getSupabase().auth.updateUser({ password: form.password });
    if (error && error.code !== 'same_password') toast.error('تم تفعيل حسابك، لكن تعذر حفظ كلمة المرور الجديدة. غيّرها من «الأمان» في حسابك', { duration: 9000 });
    else toast.success('تم تفعيل حسابك، أهلًا بك');
    router.replace(next); router.refresh();
  }
  async function resend() {
    const { error } = await getSupabase().auth.resend({ type: 'signup', email: form.email.trim(), options: { emailRedirectTo: authRedirect(next) } });
    if (error) toast.error(errorMessage(error)); else toast.success('أُعيد إرسال رسالة التفعيل');
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = registerSchema.safeParse(form);
    if (!parsed.success) return setError(firstError(parsed));
    setLoading(true); setError(null);
    try {
      const { data, error } = await getSupabase().auth.signUp({
        email: parsed.data.email.trim(), password: parsed.data.password,
        options: { data: { full_name: parsed.data.full_name, ...accountData(seller, plan) }, emailRedirectTo: authRedirect(next) },
      });
      if (error) return setError(errorMessage(error));
      // Supabase يعيد مستخدمًا بلا هويات إذا كان البريد مسجلًا مسبقًا
      if (data.user && data.user.identities?.length === 0) return setError('هذا البريد مسجل مسبقًا، سجّل الدخول أو استعد كلمة المرور');
      if (data.session) { router.replace(next); router.refresh(); } else setSent(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <div className="text-center">
        <div className="mx-auto grid h-20 w-20 place-items-center rounded-3xl bg-gradient-to-br from-brand-400 to-brand-600 text-white shadow-glow"><MailCheck className="h-10 w-10" /></div>
        <h1 className="mt-6 text-2xl font-extrabold">تحقق من بريدك</h1>
        <p className="mt-2 text-ink-soft">أرسلنا رسالة التفعيل إلى <b dir="ltr">{form.email}</b></p>
        <p className="mb-3 mt-5 text-sm text-ink-soft">اكتب الرمز الذي في الرسالة، أو افتح الرابط إن وجدته فيها.</p>
        <ConfirmCode email={form.email} onDone={confirmed} />
        <button type="button" disabled={loading} onClick={() => enter(false)} className="mt-4 py-2 text-sm font-bold text-brand-600">فعّلت حسابي من الرابط، متابعة</button>
        <div className="mt-1 flex justify-center gap-6 text-sm font-bold text-brand-600"><button onClick={resend} className="py-2">إعادة الإرسال</button><button onClick={() => setSent(false)} className="py-2">تعديل البريد</button></div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <div><h1 className="text-[28px] font-bold md:text-4xl">{seller ? 'إنشاء حساب تاجر' : 'إنشاء حساب'}</h1><p className="mt-2 text-ink-soft">{!seller ? 'حساب واحد لكل متاجر سوقي. يستغرق دقيقة.' : step === 'plan' ? 'اختر النظام المناسب لمتجرك.' : 'بياناتك أولًا، ثم بيانات المتجر بعد تفعيل البريد.'}</p></div>
      <div role="tablist" aria-label="نوع الحساب" className="grid grid-cols-2 gap-1 rounded-2xl bg-mist p-1">
        {([[false, 'عميل', <ShoppingBag key="i" />], [true, 'تاجر', <Store key="i" />]] as const).map(([v, l, i]) => (
          <button key={l} type="button" role="tab" aria-selected={seller === v} onClick={() => { setSeller(v); setStep('plan'); setError(null); }} className={cn('flex h-12 items-center justify-center gap-2 rounded-xl font-bold transition [&>svg]:h-5 [&>svg]:w-5', seller === v ? 'bg-white text-brand-700 shadow-sm' : 'text-ink-soft')}>{i}{l}</button>
        ))}
      </div>
      {seller && step === 'plan' ? (
        <>
          <SellerPlans value={plan} onChange={setPlan} />
          <Button type="button" className="h-14 w-full rounded-2xl text-base" variant="accent" disabled={!plan} onClick={() => setStep('account')}>متابعة</Button>
        </>
      ) : <>
      {seller && <button type="button" onClick={() => setStep('plan')} className="flex items-center gap-1.5 text-sm font-bold text-brand-600"><ArrowRight className="h-4 w-4" />تغيير النظام المختار</button>}
      <GoogleButton next={next} seller={seller} label={seller ? 'تاجر جديد بحساب Google' : undefined} />
      <Field label="الاسم الكامل"><Input autoComplete="name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></Field>
      <Field label="البريد الإلكتروني"><Input type="email" autoComplete="email" dir="ltr" className="text-left" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
      <Field label="كلمة المرور" hint="8 أحرف على الأقل"><Input type="password" autoComplete="new-password" dir="ltr" className="text-left" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-600">{error}</p>}
      <Button className="h-14 w-full rounded-2xl text-base" variant="accent" loading={loading}>{seller ? 'إنشاء حساب التاجر' : 'إنشاء الحساب'}</Button>
      </>}
      <p className="text-center text-sm text-ink-soft">لديك حساب؟ <Link href="/auth/login" className="font-bold text-brand-600">سجّل الدخول</Link></p>
    </form>
  );
}
export default function RegisterPage() { return <Suspense><RegisterForm /></Suspense>; }
