import type { Metadata } from 'next';
import { directoryOnce, treeOnce } from '@/lib/api/catalog-server';
import { StoreDirectory } from '@/components/shop/store-directory';
import { StoryBar } from '@/components/stories/story-bar';

export const revalidate = 1800;
export const metadata: Metadata = { title: 'المتاجر', alternates: { canonical: '/stores' } };

export default async function StoresPage() {
  const [data, cats] = await Promise.all([directoryOnce(), treeOnce()]);
  return (
    <div className="container space-y-6 py-6 md:py-8">
      <StoryBar />
      <section>
        <h1 className="mb-4 text-2xl font-semibold md:text-3xl">المتاجر على سوقي</h1>
        <StoreDirectory data={data} categories={cats} />
      </section>
    </div>
  );
}
