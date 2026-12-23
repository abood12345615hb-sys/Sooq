import type { Sb } from '@/lib/supabase/types';
import type { ProductCardData } from '@/lib/types';
import { searchProducts } from './catalog';

export type TrendingItem = ProductCardData & { rank: number; views: number; sold: number; growth: number | null; is_new: boolean };
export type TrendingData = { products: TrendingItem[]; searches: { q: string; n: number }[]; categories: { slug: string; name: string; score: number }[] };

export async function loadTrending(sb: Sb, days: number, category: string | null): Promise<TrendingData> {
  let data: TrendingData = { products: [], searches: [], categories: [] };
  const { data: r, error } = await sb.rpc('get_trending', { p_days: days, p_category: category, p_limit: 30 });
  if (!error && r) data = r as TrendingData;
  // احتياطي: عند قلة البيانات نعرض الأكثر رواجًا حسب ترتيب البحث
  if (data.products.length < 4) {
    const fb = await searchProducts(sb, { sort: 'trending', category: category ?? undefined, limit: 24 }).catch(() => ({ items: [] as ProductCardData[] }));
    const seen = new Set(data.products.map((p) => p.id));
    const extra = fb.items.filter((p) => !seen.has(p.id));
    data = { ...data, products: [...data.products, ...extra.map((p, i) => ({ ...p, rank: data.products.length + i + 1, views: 0, sold: 0, growth: null, is_new: false }))] };
  }
  return data;
}
