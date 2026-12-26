import type { Metadata } from 'next';
import { SectionPage } from '@/components/shop/section-page';

export const revalidate = 1800;
export const metadata: Metadata = { title: 'المواد الغذائية والهايبرماركت', alternates: { canonical: '/grocery' } };
export default function Page() {
  return <SectionPage section="grocery" title="المواد الغذائية" text="تسوّق بالمنتج، أو اختر متجرًا وتصفّح ما عنده" img="basket" tint="#FFF5DA" />;
}
