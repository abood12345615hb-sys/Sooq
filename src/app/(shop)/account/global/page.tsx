'use client';
import { useMoney } from '@/hooks/use-settings';
import Link from 'next/link';
import { Globe } from 'lucide-react';
import { getSupabase } from '@/lib/supabase/client';
import { useQuery } from '@/hooks/use-query';
import { formatDate, formatNumber } from '@/lib/format';
import { GLOBAL_STATUS } from '@/lib/status';
import type { GlobalOrder } from '@/lib/global-orders';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState, Skeleton } from '@/components/ui/misc';

export default function GlobalOrders() {
  const money = useMoney();
  const { data, loading } = useQuery(async () => {
    const { data, error } = await getSupabase().rpc('global_my_orders');
    if (error) throw error;
    return data as GlobalOrder[];
  }, [], { key: 'global-orders', ttl: 0 });
  if (loading && !data) return <Skeleton className="h-64" />;
  if (!data?.length) return <div className="tile"><EmptyState icon={<Globe />} title="لا توجد طلبات عالمية" text="أرسل روابط منتجاتك من المتاجر العالمية ونحسب لك السعر." action={<Link href="/global"><Button>طلب جديد</Button></Link>} /></div>;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between"><h1 className="text-xl font-bold">طلباتي العالمية</h1><Link href="/global"><Button size="sm">طلب جديد</Button></Link></div>
      {data.map((o) => (
        <Link key={o.id} href={`/account/global/${o.id}`} className="card flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-1"><p className="font-bold" dir="auto">{o.store.name} · <span dir="ltr">{o.order_no}</span></p><p className="mt-0.5 text-xs text-ink-muted">{formatNumber(o.items.length)} منتجات · {formatDate(o.created_at)}</p></div>
          {o.total && <b className="text-sm">{money(o.total)}</b>}<StatusBadge map={GLOBAL_STATUS} value={o.status} />
        </Link>
      ))}
    </div>
  );
}
