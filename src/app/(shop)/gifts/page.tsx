import type { Metadata } from 'next';
import { SectionPage } from '@/components/shop/section-page';

export const revalidate = 1800;
export const metadata: Metadata = { title: 'التحف والهدايا', alternates: { canonical: '/gifts' } };
export default function Page() {
  return <SectionPage section="gifts" title="التحف والهدايا" text="هدايا وتحف لكل مناسبة من متاجر سوقي" img="wrapped-gift" tint="#FCE9F1" />;
}
