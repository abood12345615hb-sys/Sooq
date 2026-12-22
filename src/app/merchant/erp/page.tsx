'use client';
import { useEffect, useState } from 'react';
import { Banknote, TrendingUp, PackageX, HandCoins, Truck } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { useMerchant } from '@/hooks/use-merchant';
import { useErp } from '@/hooks/use-erp';
import { dailyCash, profit, lowStock, dayOf } from '@/lib/erp/reports';
import { fmtMoney } from '@/lib/erp/money';
import { errorMessage } from '@/lib/utils';
import { PageHeader } from '@/components/dashboard/shell';
import { StatCard } from '@/components/dashboard/widgets';
import { Button } from '@/components/ui/button';

export default function ErpHome() {
  const e = useErp();
  const sb = getSupabase();
  const { can } = useMerchant();
  const [link, setLink] = useState<boolean | null>(null);
  const today = dayOf(new Date().toISOString());
  const cash = dailyCash(e.state, today);
  const pr = profit(e.state, today, today);
  const low = lowStock(e.state);
  const owedToUs = Object.entries(e.state.balance).filter(([id, b]) => b > 0 && e.state.parties[id]?.kind !== 'supplier').reduce((a, [, b]) => a + b, 0);
  const weOwe = Object.entries(e.state.balance).filter(([id, b]) => b > 0 && e.state.parties[id]?.kind === 'supplier').reduce((a, [, b]) => a + b, 0);

  useEffect(() => {
    if (!e.storeId || !e.online) return;
    sb.from('erp_store_settings').select('link_platform_sales').eq('store_id', e.storeId).maybeSingle()
      .then(({ data }: any) => setLink(!!data?.link_platform_sales));
  }, [e.storeId, e.online, sb]);

  async function toggleLink() {
    const { error } = await sb.rpc('erp_set_link', { p_store: e.storeId, p_on: !link });
    if (error) return toast.error(errorMessage(error));
    setLink(!link);
    toast.success(!link ? 'سيُسجَّل صافي مبيعات المنصة المسلّمة في دفاترك' : 'أُوقف ربط مبيعات المنصة');
  }

  return (
    <>
      <PageHeader title="محلي — إدارة المحل" subtitle="مخزنك الرئيسي ومبيعاتك ومشترياتك وديونك في مكان واحد، تعمل حتى بدون إنترنت" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard index={0} label="صندوق اليوم (صافي)" value={fmtMoney(cash.net)} icon={<Banknote />} hint={`داخل ${fmtMoney(cash.in)} · خارج ${fmtMoney(cash.out)}`} />
        {e.showCost
          ? <StatCard index={1} label="ربح اليوم" value={fmtMoney(pr.profit)} icon={<TrendingUp />} color="#16A34A" hint={`مبيعات ${fmtMoney(pr.revenue)} · مصروفات ${fmtMoney(pr.expenses)}`} />
          : <StatCard index={1} label="مبيعات اليوم" value={fmtMoney(pr.revenue)} icon={<TrendingUp />} color="#16A34A" />}
        <StatCard index={2} label="أصناف ناقصة" value={low.length} icon={<PackageX />} color="#FF7916" />
        <StatCard index={3} label="ديون لك على العملاء" value={fmtMoney(owedToUs)} icon={<HandCoins />} color="#7C3AED" hint={`عليك للموردين ${fmtMoney(weOwe)}`} />
      </div>

      {e.rejections.length > 0 && (
        <section className="card mt-6 p-5">
          <h2 className="mb-2 font-bold text-red-700">عمليات رفضها الخادم</h2>
          <p className="mb-3 text-sm text-ink-soft">هذه العمليات محفوظة في سجلك المحلي ولم تُحذف، لكنها غير موجودة عند الخادم. راجعها وصحّح ما يلزم بمستند جديد.</p>
          <ul className="space-y-1 text-sm">{e.rejections.slice(-10).reverse().map((r) => <li key={r.id}>• <b>{r.type}</b>: {r.reason}</li>)}</ul>
        </section>
      )}

      {can('erp') && (
        <section className="card mt-6 flex flex-wrap items-center gap-4 p-5">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-brand-50 text-brand-700"><Truck className="h-5 w-5" /></span>
          <div className="min-w-[220px] flex-1">
            <h2 className="font-bold">ربط مبيعات المنصة بدفاتري</h2>
            <p className="text-sm text-ink-soft">عند تسليم طلب من سوقي يُسجَّل صافي ما تستحقه كمبيعات منصة في تقاريرك (دون أي أثر على مخزن محلك).</p>
          </div>
          <Button variant={link ? 'danger' : 'primary'} disabled={link === null || !e.online || !e.writable} onClick={toggleLink}>
            {link === null ? '...' : link ? 'إيقاف الربط' : 'تفعيل الربط'}
          </Button>
        </section>
      )}
    </>
  );
}
