import type { Metadata } from 'next';
import { getPublicSupabase } from '@/lib/supabase/server';
import { loadTrending } from '@/lib/api/trending';
import { TrendingView } from '@/components/shop/trending-view';

export const revalidate = 600;
export const metadata: Metadata = { title: 'الترندات — الأكثر رواجًا الآن', description: 'المنتجات الأكثر مشاهدة وطلبًا على سوقي الآن' };

export default async function TrendingPage() {
  return <TrendingView initial={await loadTrending(getPublicSupabase(), 7, null)} />;
}
