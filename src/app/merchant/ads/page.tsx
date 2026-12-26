'use client';
import { useState } from 'react';
import { Megaphone, Search } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { useMerchant } from '@/hooks/use-merchant';
import { useQuery } from '@/hooks/use-query';
import { formatDate, formatNumber, formatPrice, formatDays } from '@/lib/format';
import { AD_STATUS } from '@/lib/status';
import type { ProductCardData } from '@/lib/types';
import { cn, errorMessage } from '@/lib/utils';
import { PageHeader } from '@/components/dashboard/shell';
import { PayRequest, type PayFor } from '@/components/dashboard/pay-request';
import { Table, Td } from '@/components/dashboard/widgets';
import { PromoCarousel } from '@/components/shop/promo-carousel';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Modal, Skeleton } from '@/components/ui/misc';

type Pkg = { id: number; name: string; placement: string; target: 'product' | 'store'; social: boolean; days: number; price: number };
type Ad = { id: string; status: string; target: string; headline: string | null; starts_at: string | null; ends_at: string | null; impressions: number; clicks: number; note: string | null; subscription_id: string | null; products: { name: string } | null; ad_packages: { name: string; price: number } | null };

export default function MerchantAds() {
  const sb = getSupabase();
  const { store, can } = useMerchant();
  const [open, setOpen] = useState(false); const [pkg, setPkg] = useState<Pkg | null>(null);
  const [q, setQ] = useState(''); const [product, setProduct] = useState<ProductCardData | null>(null);
  const [t, setT] = useState({ headline: '', body: '' }); const [busy, setBusy] = useState(false); const [pay, setPay] = useState<PayFor | null>(null);
  const ads = useQuery(async () => {
    if (!store) return [];
    return ((await sb.from('ad_campaigns').select('id,status,target,headline,starts_at,ends_at,impressions,clicks,note,subscription_id, products(name), ad_packages(name,price)').eq('store_id', store.id).order('created_at', { ascending: false }).limit(100)).data ?? []) as unknown as Ad[];
  }, [store?.id]);
  const pkgs = useQuery(async () => ((await sb.from('ad_packages').select('id,name,placement,target,social,days,price').eq('is_active', true).neq('placement', 'search').order('price')).data ?? []) as Pkg[]);
  const found = useQuery(async () => {
    if (!store || pkg?.target !== 'product') return [];
    const { data } = await sb.rpc('search_products', { p_q: q.trim() || null, p_store: store.slug, p_limit: 8, p_in_stock: true });
    return (data?.items ?? []) as ProductCardData[];
  }, [q, store?.slug, pkg?.target]);

  function reset() { setOpen(false); setPkg(null); setProduct(null); setQ(''); setT({ headline: '', body: '' }); }
  async function submit() {
    if (!store || !pkg) return;
    setBusy(true);
    const { data, error } = await sb.rpc('merchant_create_ad', { p_store: store.id, p_package: pkg.id, p_product: product?.id ?? null, p_headline: t.headline || null, p_body: t.body || null });
    setBusy(false);
    if (error) return toast.error(errorMessage(error));
    reset(); ads.reload();
    if (pkg.price > 0) setPay({ kind: 'ad', ad: data as string, amount: pkg.price, title: `دفع إعلان: ${pkg.name}` }); else toast.success('أُرسل الإعلان للمراجعة');
  }
  async function cancel(id: string) {
    if (!confirm('إلغاء هذا الإعلان؟')) return;
    const { error } = await sb.rpc('merchant_cancel_ad', { p_ad: id });
    if (error) return toast.error(errorMessage(error));
    ads.reload();
  }
  if (!can('products')) return <p className="card p-6 text-ink-soft">لا تملك صلاحية إدارة الإعلانات.</p>;
  const ready = pkg && (pkg.target === 'store' || product);
  return (
    <div>
      <PageHeader title="الإعلانات الممولة" subtitle="اختر المكان والمدة، ثم حوّل المبلغ وأرسل الإثبات. يبدأ الإعلان بعد موافقة الإدارة."
        actions={<Button onClick={() => setOpen(true)}><Megaphone className="h-4 w-4" /> إعلان جديد</Button>} />
      {ads.loading && !ads.data ? <Skeleton className="h-48" /> : (
        <Table head={['الإعلان', 'الباقة', 'الفترة', 'ظهور', 'نقرات', 'الحالة', '']} empty={!ads.data?.length}>
          {ads.data?.map((a) => (
            <tr key={a.id}><Td className="font-semibold">{a.target === 'store' ? 'متجرك' : a.products?.name}{a.headline && <span className="block text-xs font-normal text-ink-muted">{a.headline}</span>}</Td>
              <Td>{a.subscription_id ? <Badge tone="violet">ضمن باقتك</Badge> : <>{a.ad_packages?.name}<span className="block text-xs text-ink-muted">{formatPrice(a.ad_packages?.price)}</span></>}</Td>
              <Td className="text-xs">{a.starts_at ? `${formatDate(a.starts_at)} ← ${formatDate(a.ends_at!)}` : '—'}</Td><Td>{formatNumber(a.impressions)}</Td><Td>{formatNumber(a.clicks)}</Td>
              <Td><StatusBadge map={AD_STATUS} value={a.status} />{a.note && <span className="block text-[11px] text-red-600">{a.note}</span>}</Td>
              <Td>{a.status === 'requested' && <div className="flex gap-1">{can('finance') && <Button size="sm" onClick={() => setPay({ kind: 'ad', ad: a.id, amount: Number(a.ad_packages?.price), title: `دفع إعلان: ${a.ad_packages?.name}` })}>ادفع</Button>}<Button size="sm" variant="ghost" onClick={() => cancel(a.id)}>إلغاء</Button></div>}</Td></tr>
          ))}
        </Table>
      )}
      <Modal open={open} onClose={reset} title="إعلان جديد" wide>
        <div className="space-y-4">
          <div><p className="label">أين يظهر؟</p>
            <div className="grid gap-2">{pkgs.data?.map((p) => (
              <button key={p.id} onClick={() => { setPkg(p); if (p.target === 'store') setProduct(null); }} aria-pressed={pkg?.id === p.id} className={cn('flex items-center justify-between gap-3 rounded-xl p-3 text-right text-sm ring-2', pkg?.id === p.id ? 'bg-brand-50 ring-brand-500' : 'ring-slate-200')}>
                <span><b className="block">{p.name}</b><span className="text-xs text-ink-muted">{p.placement === 'home' ? 'بنر في الصفحة الرئيسية' : 'بين المنتجات بوسم «ممول»'} · {formatDays(p.days)}{p.social ? ' · مع نشر على حسابات سوقي' : ''}</span></span><b className="shrink-0">{formatPrice(p.price)}</b></button>
            ))}</div>
            {pkgs.data && !pkgs.data.length && <p className="text-sm text-ink-muted">لا توجد باقات إعلان متاحة الآن.</p>}
          </div>
          {pkg?.target === 'product' && (
            <div><p className="label">المنتج</p>
              {product ? <div className="flex items-center justify-between rounded-xl bg-brand-50 p-3 text-sm"><b>{product.name}</b><button className="text-xs underline" onClick={() => setProduct(null)}>تغيير</button></div> : (
                <>
                  <div className="relative"><Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" /><Input className="pr-9" placeholder="ابحث في منتجات متجرك" value={q} onChange={(e) => setQ(e.target.value)} /></div>
                  <div className="mt-2 grid grid-cols-4 gap-2">{found.data?.map((p) => <button key={p.id} onClick={() => setProduct(p)} className="overflow-hidden rounded-xl text-[11px] ring-1 ring-slate-200">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {p.image && <img src={p.image} alt="" className="aspect-square w-full object-cover" />}<span className="line-clamp-1 p-1">{p.name}</span></button>)}</div>
                </>
              )}
            </div>
          )}
          {ready && pkg.placement === 'home' && (
            <>
              <Field label={`العنوان (${t.headline.length}/60)`} hint="السعر والخصم يظهران من بيانات المنتج، فلا تكتبهما"><Input maxLength={60} value={t.headline} onChange={(e) => setT({ ...t, headline: e.target.value })} placeholder={product?.name ?? store?.name} /></Field>
              <Field label={`الوصف (${t.body.length}/120)`}><Input maxLength={120} value={t.body} onChange={(e) => setT({ ...t, body: e.target.value })} /></Field>
              <div className="pointer-events-none"><p className="label">معاينة</p><PromoCarousel compact slides={[{ id: 'x', title: t.headline || product?.name || store?.name || '', subtitle: t.body || null, link: '/', theme: 'teal', ends_at: null, image_url: product?.image ?? store?.logo_url ?? null, sponsored: true, price: product?.price }]} /></div>
            </>
          )}
          <Button className="w-full" size="lg" disabled={!ready} loading={busy} onClick={submit}>{pkg && pkg.price > 0 ? `متابعة الدفع · ${formatPrice(pkg.price)}` : 'إرسال للمراجعة'}</Button>
        </div>
      </Modal>
      {store && <PayRequest store={store.id} pay={pay} onClose={() => setPay(null)} onDone={ads.reload} />}
    </div>
  );
}
