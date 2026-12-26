import type { Metadata } from 'next';
import { getPublicSupabase } from '@/lib/supabase/server';
import { Art } from '@/components/ui/art';
import { GlobalRequest } from '@/components/shop/global-request';
import type { GlobalStore } from '@/lib/global-orders';

export const revalidate = 900;
export const metadata: Metadata = { title: 'المتاجر العالمية', description: 'أرسل روابط منتجاتك من المتاجر العالمية ونوصلها إلى اليمن بسعر نهائي توافق عليه قبل الدفع', alternates: { canonical: '/global' } };

export default async function Page() {
  const { data } = await getPublicSupabase().from('global_stores').select('id,name,domains,note,color').eq('is_active', true).order('sort');
  return (
    <div className="container max-w-3xl space-y-5 py-5 md:py-8">
      <header className="tint flex items-center gap-4 rounded-[24px] p-4 md:p-6" style={{ '--tint': '#EEEAFB' } as React.CSSProperties}>
        <Art name="department-store" size={96} priority className="h-16 w-16 shrink-0 md:h-24 md:w-24" />
        <div><h1 className="text-xl font-bold md:text-3xl">المتاجر العالمية</h1><p className="mt-0.5 text-sm text-ink-soft">أرسل الروابط، ونرسل لك السعر النهائي شاملًا التوصيل. لا تدفع قبل موافقتك.</p></div>
      </header>
      <GlobalRequest stores={(data as GlobalStore[]) ?? []} />
    </div>
  );
}
