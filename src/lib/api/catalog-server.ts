import 'server-only';
import { cache } from 'react';
import { getPublicSupabase } from '@/lib/supabase/server';
import { getCategories, getCategoryTree, getProduct, getStoreDirectory } from './catalog';

/** تُستدعى من العنوان ومن الصفحة معًا، وتصل لقاعدة البيانات مرة واحدة */
export const productOnce = cache((slug: string) => getProduct(getPublicSupabase(), slug));
/**
 * الصفحات الجاهزة مع كل نشر حتى لا ينتظر أول زائر بناءها. ما عداها يُبنى عند أول زيارة،
 * وأي تعذّر هنا لا يوقف النشر.
 */
export async function slugsToBuild(table: 'products' | 'stores' | 'categories', limit: number) {
  try {
    const q = getPublicSupabase().from(table).select('slug').limit(limit);
    const { data } = await (table === 'categories' ? q.eq('is_active', true).order('sort')
      : table === 'stores' ? q.eq('status', 'active').order('rating_count', { ascending: false })
      : q.in('status', ['active', 'out_of_stock']).order('created_at', { ascending: false }));
    return ((data ?? []) as { slug: string }[]).map(({ slug }) => ({ slug }));
  } catch { return []; }
}
export const treeOnce = cache(() => getCategoryTree(getPublicSupabase()));
export const directoryOnce = cache(() => getStoreDirectory(getPublicSupabase()));
export const categoriesOnce = cache(() => getCategories(getPublicSupabase()));
