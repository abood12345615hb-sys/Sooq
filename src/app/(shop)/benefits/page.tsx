import type { Metadata } from 'next';
import { Art } from '@/components/ui/art';
import { BenefitsView } from '@/components/shop/benefits-view';

export const metadata: Metadata = { title: 'المزايا والعروض', description: 'كوبونات سوقي والمتاجر والهدايا والمسابقات المتاحة الآن', alternates: { canonical: '/benefits' } };
export default function Page() {
  return (
    <div className="container space-y-5 py-5 md:py-8">
      <header className="tint flex items-center gap-4 rounded-[24px] p-4 md:p-6" style={{ '--tint': '#FFF0E3' } as React.CSSProperties}>
        <Art name="label" size={96} priority className="h-16 w-16 shrink-0 md:h-24 md:w-24" />
        <div><h1 className="text-xl font-bold md:text-3xl">المزايا والعروض</h1><p className="mt-0.5 text-sm text-ink-soft">كوبونات وهدايا ومسابقات بشروطها ومواعيد انتهائها</p></div>
      </header>
      <BenefitsView />
    </div>
  );
}
