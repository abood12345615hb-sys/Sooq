import type { Metadata } from 'next';
import { getPublicSupabase } from '@/lib/supabase/server';
import { searchProducts } from '@/lib/api/catalog';
import { CatalogResults } from '@/components/shop/catalog-results';
import { PER_PAGE } from '@/lib/search-params';

export const revalidate = 900;
export const metadata: Metadata = { title: 'البحث', robots: { index: false, follow: true } };

export default async function SearchPage() {
  const initial = await searchProducts(getPublicSupabase(), { limit: PER_PAGE });
  return (
    <div className="container py-8">
      <CatalogResults initial={initial} titled />
    </div>
  );
}
