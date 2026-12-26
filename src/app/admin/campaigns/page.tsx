'use client';
import { useState } from 'react';
import { Copy, Link2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { env } from '@/lib/env';
import { useQuery } from '@/hooks/use-query';
import { useSession } from '@/hooks/use-session';
import { searchProducts } from '@/lib/api/catalog';
import { formatDate, formatNumber, formatPrice } from '@/lib/format';
import { errorMessage } from '@/lib/utils';
import type { ProductCardData } from '@/lib/types';
import { PageHeader } from '@/components/dashboard/shell';
import { Table, Td } from '@/components/dashboard/widgets';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { Modal } from '@/components/ui/misc';

type L = { code: string; title: string; target: string; channel: string; post_text: string | null; ends_at: string | null; is_active: boolean; clicks: number; orders: number; revenue: number };
const CH: Record<string, string> = { instagram: 'إنستغرام', facebook: 'فيسبوك', tiktok: 'تيك توك', whatsapp: 'واتساب', telegram: 'تيليجرام', other: 'أخرى' };
const PAGES: [string, string][] = [['/', 'الرئيسية'], ['/benefits', 'المزايا والعروض'], ['/search?sort=discount', 'المنتجات المخفّضة'], ['/grocery', 'المواد الغذائية'], ['/gifts', 'التحف والهدايا'], ['/global', 'المتاجر العالمية'], ['/trending', 'الترندات'], ['/stores', 'المتاجر']];
const url = (c: string) => `${env.siteUrl}/go/${c}`;
const copy = (s: string, m: string) => navigator.clipboard.writeText(s).then(() => toast.success(m)).catch(() => toast.error('تعذّر النسخ'));

export default function Campaigns() {
  const sb = getSupabase();
  const { user } = useSession();
  const [e, setE] = useState<(Partial<L> & { isNew?: boolean; image?: string | null }) | null>(null);
  const [q, setQ] = useState(''); const [found, setFound] = useState<ProductCardData[]>([]);
  const { data, error, reload } = useQuery(async () => {
    const { data, error } = await sb.from('campaign_links').select('*').order('created_at', { ascending: false }).limit(200);
    if (error) throw error;
    return data as L[];
  });
  const stores = useQuery(async () => ((await sb.from('stores').select('name,slug').eq('status', 'active').order('name')).data ?? []) as { name: string; slug: string }[]);
  function pick(p: ProductCardData) {
    setFound([]); setQ('');
    setE({ ...e, target: `/p/${p.slug}`, title: e?.title || p.name, image: p.image, post_text: `${p.name}\n${p.discount_percent ? `خصم ${p.discount_percent}%: ` : ''}${formatPrice(p.price)}${p.original_price ? ` بدلًا من ${formatPrice(p.original_price)}` : ''}\nتسوّق الآن من سوقي 👇` });
  }
  async function save() {
    if (!e?.title || !e.target) return toast.error('اختر الوجهة واكتب اسم الحملة');
    const row = { title: e.title.trim(), target: e.target, channel: e.channel ?? 'instagram', post_text: e.post_text?.trim() || null, ends_at: e.ends_at || null, is_active: e.is_active ?? true };
    const code = e.code || Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => (n % 36).toString(36)).join('');
    const { error } = e.isNew ? await sb.from('campaign_links').insert({ ...row, code, created_by: user!.id }) : await sb.from('campaign_links').update(row).eq('code', e.code!);
    if (error) return toast.error(error.code === '23505' ? 'هذا الاسم المختصر مستخدم' : errorMessage(error));
    toast.success('حُفظ الرابط'); setE(null); reload();
  }
  return (
    <div>
      <PageHeader title="روابط الحملات" subtitle="رابط لكل منشور على حسابات سوقي يفتح المنتج أو العرض مباشرة، ويقيس الضغطات والطلبات."
        actions={<Button onClick={() => setE({ isNew: true, channel: 'instagram', is_active: true })}><Plus className="h-4 w-4" /> رابط جديد</Button>} />
      {error ? <p className="card p-6 text-red-600">{error}</p> : (
        <Table head={['الحملة', 'القناة', 'الوجهة', 'ضغطات', 'طلبات', 'قيمة الطلبات', 'الحالة', '']} empty={!data?.length}>
          {data?.map((l) => {
            const ended = !l.is_active || (l.ends_at && new Date(l.ends_at) < new Date());
            return <tr key={l.code}><Td className="font-semibold">{l.title}<button onClick={() => copy(url(l.code), 'نُسخ الرابط')} className="flex items-center gap-1 text-xs font-normal text-brand-600" dir="ltr"><Copy className="h-3 w-3" />/go/{l.code}</button></Td><Td>{CH[l.channel]}</Td><Td dir="ltr" className="max-w-40 truncate text-xs">{l.target}</Td>
              <Td>{formatNumber(l.clicks)}</Td><Td>{formatNumber(l.orders)}</Td><Td>{formatPrice(l.revenue)}</Td><Td><Badge tone={ended ? 'gray' : 'green'}>{ended ? 'منتهٍ' : l.ends_at ? `حتى ${formatDate(l.ends_at)}` : 'يعمل'}</Badge></Td>
              <Td><div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => copy(`${l.post_text ?? l.title}\n${url(l.code)}`, 'نُسخ نص المنشور')}>نسخ المنشور</Button><Button size="sm" variant="ghost" onClick={() => setE(l)}>تعديل</Button></div></Td></tr>;
          })}
        </Table>
      )}
      <Modal open={!!e} onClose={() => setE(null)} title={e?.isNew ? 'رابط حملة' : 'تعديل الحملة'} wide>
        {e && (
          <div className="space-y-4">
            <div><p className="label">يفتح</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <Select aria-label="صفحة" value={PAGES.some(([v]) => v === e.target) ? e.target : ''} onChange={(x) => x.target.value && setE({ ...e, target: x.target.value, image: null })}><option value="">صفحة أو قسم…</option>{PAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
                <Select aria-label="متجر" value={e.target?.startsWith('/s/') ? e.target : ''} onChange={(x) => x.target.value && setE({ ...e, target: x.target.value, image: null })}><option value="">متجر…</option>{stores.data?.map((s) => <option key={s.slug} value={`/s/${s.slug}`}>{s.name}</option>)}</Select>
              </div>
              <form className="mt-2 flex gap-2" onSubmit={async (x) => { x.preventDefault(); try { setFound((await searchProducts(sb, { q, limit: 8 })).items); } catch (y) { toast.error(errorMessage(y)); } }}><Input value={q} onChange={(x) => setQ(x.target.value)} placeholder="أو ابحث عن منتج" /><Button>بحث</Button></form>
              {found.length > 0 && <div className="mt-2 grid grid-cols-4 gap-2">{found.map((p) => <button key={p.id} type="button" onClick={() => pick(p)} className="overflow-hidden rounded-xl text-[11px] ring-1 ring-slate-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p.image && <img src={p.image} alt="" className="aspect-square w-full object-cover" />}<span className="line-clamp-1 p-1">{p.name}</span></button>)}</div>}
              {e.target && <p className="mt-2 flex items-center gap-1.5 text-xs text-brand-700" dir="ltr"><Link2 className="h-3.5 w-3.5" />{e.target}</p>}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="اسم الحملة"><Input maxLength={120} value={e.title ?? ''} onChange={(x) => setE({ ...e, title: x.target.value })} /></Field>
              <Field label="القناة"><Select value={e.channel ?? 'instagram'} onChange={(x) => setE({ ...e, channel: x.target.value })}>{Object.entries(CH).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
              {e.isNew && <Field label="اسم مختصر في الرابط (اختياري)"><Input dir="ltr" maxLength={40} placeholder="eid-offer" value={e.code ?? ''} onChange={(x) => setE({ ...e, code: x.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} /></Field>}
              <Field label="ينتهي في (اختياري)"><Input type="datetime-local" value={e.ends_at ? new Date(new Date(e.ends_at).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''} onChange={(x) => setE({ ...e, ends_at: x.target.value ? new Date(x.target.value).toISOString() : null })} /></Field>
            </div>
            <Field label="نص المنشور" hint="السعر المكتوب مأخوذ من المنتج الآن. راجعه إن تغيّر السعر"><Textarea rows={4} maxLength={1000} value={e.post_text ?? ''} onChange={(x) => setE({ ...e, post_text: x.target.value })} /></Field>
            {e.image && <a href={e.image} target="_blank" rel="noopener noreferrer" className="text-sm font-bold text-brand-600 underline">فتح صورة المنتج لحفظها للمنشور</a>}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={e.is_active ?? true} onChange={(x) => setE({ ...e, is_active: x.target.checked })} /> الرابط يعمل</label>
            <Button className="w-full" onClick={save}>حفظ</Button>
          </div>
        )}
      </Modal>
    </div>
  );
}
