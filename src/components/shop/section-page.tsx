import { getPublicSupabase } from '@/lib/supabase/server';
import { searchProducts } from '@/lib/api/catalog';
import { categoriesOnce, directoryOnce, treeOnce } from '@/lib/api/catalog-server';
import { PER_PAGE } from '@/lib/search-params';
import { Art } from '@/components/ui/art';
import { SectionView } from './section-view';

export async function SectionPage({ section, title, text, img, tint }: { section: 'grocery' | 'gifts'; title: string; text: string; img: string; tint: string }) {
  const root = (await categoriesOnce()).find((c) => c.section === section);
  const [tree, directory, initial] = await Promise.all([treeOnce(), directoryOnce(),
    root ? searchProducts(getPublicSupabase(), { category: root.slug, limit: PER_PAGE }) : { items: [], total: 0 }]);
  return (
    <div className="container space-y-5 py-5 md:py-8">
      <header className="tint flex items-center gap-4 rounded-[24px] p-4 md:p-6" style={{ '--tint': tint } as React.CSSProperties}>
        <Art name={img} size={96} priority className="h-16 w-16 shrink-0 md:h-24 md:w-24" />
        <div><h1 className="text-xl font-bold md:text-3xl">{title}</h1><p className="mt-0.5 text-sm text-ink-soft">{text}</p></div>
      </header>
      {root && initial.total > 0
        ? <SectionView root={root} subs={tree.filter((c) => c.parent_id === root.id)} initial={initial} directory={directory} section={section} />
        : <p className="tile p-8 text-center text-sm leading-7 text-ink-soft">نجهّز هذا القسم الآن. ستظهر المنتجات هنا فور إضافتها من المتاجر.</p>}
    </div>
  );
}
