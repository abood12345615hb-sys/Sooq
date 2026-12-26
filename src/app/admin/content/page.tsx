'use client';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { useQuery } from '@/hooks/use-query';
import { loadSettings, saveSetting } from '@/lib/api/admin';
import { searchProducts } from '@/lib/api/catalog';
import type { ProductCardData } from '@/lib/types';
import { PromoCarousel, type BannerLook } from '@/components/shop/promo-carousel';
import { errorMessage } from '@/lib/utils';
import { PageHeader } from '@/components/dashboard/shell';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Field, Input, Select } from '@/components/ui/field';
import { Modal } from '@/components/ui/misc';

type B = { id?: string; kind: string; title: string; subtitle: string | null; link: string | null; theme: string; sort: number; is_active: boolean; image_url: string | null; starts_at: string | null; ends_at: string | null };
const KIND: Record<string, string> = { hero: 'بنر الرئيسية', banner: 'حملة تحت حالات المتاجر', promo: 'شريط أسفل المنتجات' };
const local = (v: string | null) => (v ? new Date(new Date(v).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
const THEMES: Record<string, string> = { teal: 'from-brand-600 to-brand-400', orange: 'from-accent-600 to-accent-400', ink: 'from-brand-900 to-brand-700', violet: 'from-violet-600 to-fuchsia-500' };

export default function Content() {
  const sb = getSupabase();
  const [edit, setEdit] = useState<B | null>(null);
  const { data, reload } = useQuery(async () => ((await sb.from('content_blocks').select('*').order('kind').order('sort')).data ?? []) as B[]);
  const style = useQuery(async () => ((await loadSettings(sb, ['public_banner_style'])).public_banner_style === 'photo' ? 'photo' : 'split') as BannerLook);
  const [q, setQ] = useState(''); const [found, setFound] = useState<ProductCardData[]>([]);
  async function setLook(v: BannerLook) {
    try { await saveSetting(sb, 'public_banner_style', v); toast.success('تم اعتماد شكل البنر'); style.reload(); } catch (e) { toast.error(errorMessage(e)); }
  }
  async function save() {
    if (!edit?.title) return toast.error('العنوان مطلوب');
    if (edit.link && !edit.link.startsWith('/')) return toast.error('الرابط يجب أن يكون داخليًا ويبدأ بـ /');
    if (edit.starts_at && edit.ends_at && edit.ends_at <= edit.starts_at) return toast.error('تاريخ الانتهاء يجب أن يكون بعد البداية');
    const { id, ...row } = edit;
    const { error } = id ? await sb.from('content_blocks').update(row).eq('id', id) : await sb.from('content_blocks').insert(row);
    if (error) return toast.error(errorMessage(error));
    toast.success('تم'); setEdit(null); reload();
  }
  return (
    <div>
      <PageHeader title="المحتوى والبانرات" subtitle="شرائح الواجهة الرئيسية والعروض الترويجية" actions={<Button onClick={() => setEdit({ kind: 'hero', title: '', subtitle: '', link: '/search', theme: 'teal', sort: 0, is_active: true, image_url: null, starts_at: null, ends_at: null })}><Plus className="h-4 w-4" /> بانر</Button>} />
      <section className="card mb-6 space-y-3 p-5">
        <h2 className="font-bold">شكل البنر</h2>
        <p className="text-xs text-ink-muted">يسري على بنر الرئيسية والحملات. الصورة تظهر عند إضافتها للشريحة، وبدونها تظهر رسومات بلون الحملة.</p>
        <div className="grid gap-4 lg:grid-cols-2">
          {([['split', 'نموذج 1: المنتج في إطار'], ['photo', 'نموذج 2: صورة كاملة']] as const).map(([v, l]) => (
            <div key={v} className={`rounded-2xl p-3 ring-2 ${style.data === v ? 'ring-brand-500' : 'ring-slate-200'}`}>
              <div className="mb-2 flex items-center justify-between text-sm font-semibold">{l}{style.data === v ? <Badge tone="green">المعتمد</Badge> : <Button size="sm" variant="outline" onClick={() => setLook(v)}>اعتماد</Button>}</div>
              {data && <div className="pointer-events-none overflow-hidden"><PromoCarousel look={v} compact slides={data.filter((b) => b.kind === 'hero').sort((a, b) => Number(!!b.image_url) - Number(!!a.image_url)).slice(0, 1).map((b) => ({ ...b, id: b.id! }))} /></div>}
            </div>
          ))}
        </div>
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        {data?.map((b) => (
          <div key={b.id} className="card overflow-hidden">
            <div className={`bg-gradient-to-l p-5 text-white ${THEMES[b.theme]}`}><p className="text-xs opacity-80">{KIND[b.kind] ?? b.kind}</p><h3 className="text-xl font-extrabold">{b.title}</h3><p className="text-sm opacity-90">{b.subtitle}</p></div>
            <div className="flex items-center gap-2 p-3">
              <Badge tone={b.is_active ? 'green' : 'gray'}>{b.is_active ? 'ظاهر' : 'مخفي'}</Badge><span className="text-xs text-ink-muted" dir="ltr">{b.link}</span>
              <Button size="sm" variant="ghost" className="mr-auto" onClick={() => setEdit(b)}>تعديل</Button>
              <button onClick={async () => { if (!confirm('حذف البانر؟')) return; await sb.from('content_blocks').delete().eq('id', b.id!); reload(); }} className="rounded-lg p-2 text-red-500 hover:bg-red-50" aria-label="حذف"><Trash2 className="h-4 w-4" /></button>
            </div>
          </div>
        ))}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title="بانر">
        {edit && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="النوع"><Select value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value })}>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="اللون"><Select value={edit.theme} onChange={(e) => setEdit({ ...edit, theme: e.target.value })}><option value="teal">تركوازي</option><option value="orange">برتقالي</option><option value="ink">داكن</option><option value="violet">بنفسجي</option></Select></Field>
            <Field label="العنوان" className="col-span-2"><Input value={edit.title} maxLength={120} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></Field>
            <Field label="الوصف" className="col-span-2"><Input value={edit.subtitle ?? ''} maxLength={300} onChange={(e) => setEdit({ ...edit, subtitle: e.target.value })} /></Field>
            <Field label="الرابط"><Input dir="ltr" value={edit.link ?? ''} onChange={(e) => setEdit({ ...edit, link: e.target.value })} /></Field>
            <Field label="الترتيب"><Input type="number" value={edit.sort} onChange={(e) => setEdit({ ...edit, sort: Number(e.target.value) })} /></Field>
            <Field label="يبدأ (اختياري)"><Input type="datetime-local" value={local(edit.starts_at)} onChange={(e) => setEdit({ ...edit, starts_at: e.target.value ? new Date(e.target.value).toISOString() : null })} /></Field>
            <Field label="ينتهي (اختياري)"><Input type="datetime-local" value={local(edit.ends_at)} onChange={(e) => setEdit({ ...edit, ends_at: e.target.value ? new Date(e.target.value).toISOString() : null })} /></Field>
            <div className="col-span-2 rounded-xl bg-mist p-3">
              <p className="mb-2 text-sm font-semibold">صورة منتج من المنصة (اختياري)</p>
              {edit.image_url ? (
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={edit.image_url} alt="" className="h-16 w-16 rounded-xl object-cover" /><Button size="sm" variant="ghost" onClick={() => setEdit({ ...edit, image_url: null })}>إزالة الصورة</Button>
                </div>
              ) : (
                <>
                  <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); e.stopPropagation(); try { setFound((await searchProducts(sb, { q, limit: 8 })).items.filter((p) => p.image)); } catch (x) { toast.error(errorMessage(x)); } }}>
                    <Input className="h-10" value={q} onChange={(e) => setQ(e.target.value)} placeholder="اسم المنتج" /><Button size="sm">بحث</Button>
                  </form>
                  <div className="mt-2 grid grid-cols-4 gap-2">
                    {found.map((p) => (
                      <button key={p.id} type="button" onClick={() => { setEdit({ ...edit, image_url: p.image, link: `/p/${p.slug}`, title: edit.title || p.name }); setFound([]); }} className="overflow-hidden rounded-xl bg-white text-[10px] ring-1 ring-slate-200">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p.image!} alt="" className="aspect-square w-full object-cover" /><span className="line-clamp-1 p-1">{p.name}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
            <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand-500" checked={edit.is_active} onChange={(e) => setEdit({ ...edit, is_active: e.target.checked })} /> ظاهر</label>
          </div>
        )}
        <Button className="mt-4 w-full" onClick={save}>حفظ</Button>
      </Modal>
    </div>
  );
}
