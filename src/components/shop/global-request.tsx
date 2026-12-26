'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { useQuery } from '@/hooks/use-query';
import { useSession } from '@/hooks/use-session';
import type { Address } from '@/lib/types';
import { pickUrl, urlOk, type GlobalStore } from '@/lib/global-orders';
import { cn, errorMessage } from '@/lib/utils';
import { AddressForm } from '@/components/account/address-form';
import { QtyStepper } from './qty-stepper';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Modal } from '@/components/ui/misc';

type Line = { url: string; qty: number; details: string };
const DRAFT = 'sawqy-global-draft';
const blank = (): Line => ({ url: '', qty: 1, details: '' });

export function GlobalRequest({ stores }: { stores: GlobalStore[] }) {
  const sb = getSupabase();
  const router = useRouter();
  const { user, loading } = useSession();
  const [store, setStore] = useState<number | null>(null);
  const [lines, setLines] = useState<Line[]>([blank()]);
  const [note, setNote] = useState('');
  const [address, setAddress] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);
  const key = useMemo(() => crypto.randomUUID(), []);

  // من طُلب منه الدخول يعود فيجد ما كتبه
  useEffect(() => {
    try {
      const d = JSON.parse(sessionStorage.getItem(DRAFT) ?? 'null') as { store: number; lines: Line[]; note: string } | null;
      if (d && stores.some((s) => s.id === d.store) && Array.isArray(d.lines) && d.lines.length) { setStore(d.store); setLines(d.lines); setNote(d.note ?? ''); }
    } catch { /* مسودة تالفة */ }
  }, [stores]);
  const addresses = useQuery(async () => {
    if (!user) return [] as Address[];
    return ((await sb.from('addresses').select('*, cities(name_ar, governorates(name_ar))').is('archived_at', null).order('is_default', { ascending: false })).data as Address[]) ?? [];
  }, [user?.id]);
  useEffect(() => { if (!address && addresses.data?.length) setAddress(addresses.data[0].id); }, [addresses.data, address]);

  const s = stores.find((x) => x.id === store);
  const bad = (l: Line) => !!l.url && !!s && !urlOk(l.url, s.domains);
  const set = (i: number, p: Partial<Line>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...p } : l)));

  async function submit() {
    if (!s) return toast.error('اختر المتجر أولًا');
    const items = lines.filter((l) => l.url.trim());
    setChecked(true);
    if (!items.length) return toast.error('أضف رابط منتج واحد على الأقل');
    if (items.some(bad)) return toast.error(`تأكد أن الروابط من ${s.name}`);
    if (!user) {
      try { sessionStorage.setItem(DRAFT, JSON.stringify({ store, lines, note })); } catch { /* تخزين غير متاح */ }
      router.push('/auth/login?next=/global'); return;
    }
    if (!address) return toast.error('اختر عنوان التوصيل');
    setBusy(true);
    const { data, error } = await sb.rpc('global_submit', { p_store: s.id, p_items: items, p_address: address, p_note: note, p_key: key });
    if (error) { setBusy(false); return toast.error(errorMessage(error)); }
    try { sessionStorage.removeItem(DRAFT); } catch { /* تخزين غير متاح */ }
    toast.success('وصلنا طلبك وسنرسل السعر قريبًا');
    router.push(`/account/global/${data}`);
  }

  if (!stores.length) return <p className="tile p-8 text-center text-sm text-ink-soft">الخدمة متوقفة مؤقتًا.</p>;
  return (
    <div className="space-y-5">
      {user && <Link href="/account/global" className="tile flex items-center justify-between p-4 text-sm font-semibold">طلباتي العالمية <ChevronLeft className="h-4 w-4 text-ink-muted" /></Link>}
      <section className="card p-4 md:p-5">
        <h2 className="mb-3 font-bold">من أي متجر؟</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {stores.map((x) => (
            <button key={x.id} onClick={() => setStore(x.id)} aria-pressed={store === x.id} className={cn('flex h-14 items-center justify-center rounded-2xl text-sm font-bold ring-2 transition', store === x.id ? 'bg-brand-50 text-brand-700 ring-brand-500' : 'bg-white ring-slate-200')} dir="auto">{x.name}</button>
          ))}
        </div>
        {s?.note && <p className="mt-3 text-xs text-ink-muted">{s.note}</p>}
      </section>
      {s && (
        <>
          <section className="card space-y-3 p-4 md:p-5">
            <h2 className="font-bold">روابط المنتجات</h2>
            {lines.map((l, i) => (
              <div key={i} className="space-y-2 rounded-2xl bg-mist p-3">
                <Input dir="ltr" inputMode="url" placeholder={`https://${s.domains[0]}/…`} aria-label={`رابط المنتج ${i + 1}`} value={l.url} onChange={(e) => set(i, { url: pickUrl(e.target.value).slice(0, 1000) })} />
                {(checked || l.url.length > 12) && bad(l) && <p className="text-xs text-red-600">هذا الرابط ليس من {s.name}</p>}
                <div className="flex items-center gap-2">
                  <Input className="flex-1" placeholder="المقاس، اللون، النوع" maxLength={200} aria-label="تفاصيل المنتج" value={l.details} onChange={(e) => set(i, { details: e.target.value })} />
                  <QtyStepper qty={l.qty} max={50} onChange={(q) => (q > 0 ? set(i, { qty: q }) : setLines(lines.length > 1 ? lines.filter((_, k) => k !== i) : [blank()]))} />
                </div>
              </div>
            ))}
            {lines.length < 40 && <Button variant="outline" className="w-full" onClick={() => setLines([...lines, blank()])}><Plus className="h-4 w-4" /> منتج آخر</Button>}
            <Field label="ملاحظات (اختياري)"><Textarea value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} /></Field>
          </section>
          {user && (
            <section className="card space-y-2 p-4 md:p-5">
              <h2 className="font-bold">عنوان التوصيل</h2>
              {addresses.data?.map((a) => (
                <button key={a.id} onClick={() => setAddress(a.id)} aria-pressed={address === a.id} className={cn('block w-full rounded-2xl p-3 text-right text-sm ring-2', address === a.id ? 'bg-brand-50 ring-brand-500' : 'bg-white ring-slate-200')}>
                  <b>{a.label} · {a.recipient_name}</b><span className="block text-xs text-ink-soft">{a.cities?.governorates?.name_ar}، {a.cities?.name_ar}</span></button>
              ))}
              <Button variant="outline" className="w-full" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> عنوان جديد</Button>
            </section>
          )}
          <Button className="w-full" size="lg" variant="accent" loading={busy} disabled={loading} onClick={submit}>{user || loading ? 'أرسل للتسعير' : 'سجّل الدخول وأرسل للتسعير'}</Button>
          <p className="text-center text-xs leading-6 text-ink-muted">نحسب سعر المنتجات والشحن والرسوم ونرسلها لك. مدة التوصيل تقديرية لأنها تعتمد على المتجر والشحن الدولي.</p>
        </>
      )}
      <Modal open={adding} onClose={() => setAdding(false)} title="إضافة عنوان" wide><AddressForm onSaved={(id) => { setAdding(false); addresses.reload().then(() => setAddress(id)); }} /></Modal>
    </div>
  );
}
