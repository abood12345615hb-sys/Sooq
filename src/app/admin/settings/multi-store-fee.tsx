'use client';
import { useEffect, useState } from 'react';
import { Store } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { useQuery } from '@/hooks/use-query';
import { loadSettings, saveSetting } from '@/lib/api/admin';
import { formatPrice } from '@/lib/format';
import { errorMessage } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/misc';

const FEE = 'public_multi_store_fee';
const MODE = 'public_multi_store_fee_mode';

/** رسوم إضافية تُضاف تلقائيًا فوق رسوم التوصيل الرسمية عندما يضم الطلب أكثر من متجر (الحساب في compute_cart) */
export function MultiStoreFee() {
  const sb = getSupabase();
  const { data, loading, reload } = useQuery(() => loadSettings(sb, [FEE, MODE, 'public_default_shipping']));
  const [fee, setFee] = useState('');
  const [mode, setMode] = useState<'order' | 'per_store'>('order');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!data) return;
    setFee(String(data[FEE] ?? 0));
    setMode(data[MODE] === 'per_store' ? 'per_store' : 'order');
  }, [data]);

  async function save() {
    setBusy(true);
    try {
      await saveSetting(sb, FEE, Number(fee) || 0);
      await saveSetting(sb, MODE, mode);
      toast.success('تم حفظ الرسوم الإضافية');
      reload();
    } catch (e) { toast.error(errorMessage(e)); }
    setBusy(false);
  }
  if (loading && !data) return <Skeleton className="h-48" />;

  const base = Number(data?.public_default_shipping ?? 0);
  const n = Number(fee) || 0;
  const total = (stores: number) => base + (stores < 2 ? 0 : mode === 'per_store' ? n * (stores - 1) : n);
  return (
    <section className="card space-y-4 p-5">
      <div>
        <h2 className="flex items-center gap-2 font-bold"><Store className="h-5 w-5 text-brand-600" /> رسوم الطلب من عدة متاجر</h2>
        <p className="mt-1 text-xs text-ink-muted">الطلب من متجر واحد: رسوم التوصيل الرسمية للمحافظة فقط. الطلب من أكثر من متجر: تُضاف هذه الرسوم تلقائيًا فوقها. لا تُضاف عند الشحن المجاني أو الاستلام من نقطة. يرى العميل مبلغ توصيل واحدًا شاملًا دون تفصيل.</p>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="الرسوم الإضافية (ر.ي)" hint="0 = بلا رسوم إضافية">
          <Input inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value.replace(/\D/g, '').slice(0, 7))} />
        </Field>
        <Field label="طريقة الاحتساب">
          <Select value={mode} onChange={(e) => setMode(e.target.value === 'per_store' ? 'per_store' : 'order')}>
            <option value="order">مبلغ واحد للطلب مهما كان عدد المتاجر</option>
            <option value="per_store">عن كل متجر إضافي بعد الأول</option>
          </Select>
        </Field>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center text-xs">
        {[['متجر واحد', 1], ['متجران', 2], ['٣ متاجر', 3]].map(([l, c]) => (
          <div key={l} className="rounded-xl bg-mist p-3"><p className="text-ink-muted">{l}</p><p className="mt-1 text-sm font-bold">{formatPrice(total(Number(c)))}</p></div>
        ))}
      </div>
      <p className="text-xs text-ink-muted">مثال محسوب على رسوم الشحن الافتراضية ({formatPrice(base)}). رسوم كل محافظة تُحدَّد في الجدول أدناه.</p>
      <Button loading={busy} onClick={save}>حفظ الرسوم الإضافية</Button>
    </section>
  );
}
