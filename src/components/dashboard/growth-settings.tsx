'use client';
import { useEffect, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { loadSettings, saveSetting } from '@/lib/api/admin';
import { useQuery } from '@/hooks/use-query';
import { errorMessage } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/misc';

/** سعر الاستوري وترتيبه، وحدود الإشعارات التسويقية */
export function GrowthSettings({ only }: { only: 'story' | 'marketing' }) {
  const sb = getSupabase();
  const { data, loading } = useQuery(() => loadSettings(sb, ['story_monthly_price', 'story_interest_weight', 'marketing_limits']));
  const [v, setV] = useState({ price: '', weight: '', day: '', week: '' }); const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!data) return;
    const l = (data.marketing_limits ?? {}) as { day?: number; week?: number };
    setV({ price: String(data.story_monthly_price ?? 0), weight: String(data.story_interest_weight ?? 60), day: String(l.day ?? 1), week: String(l.week ?? 3) });
  }, [data]);
  const f = (k: keyof typeof v, label: string, hint?: string) => <Field label={label} hint={hint}><Input inputMode="numeric" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value.replace(/\D/g, '').slice(0, 8) })} /></Field>;
  async function save() {
    setBusy(true);
    try {
      if (only === 'story') { await saveSetting(sb, 'story_monthly_price', Number(v.price) || 0); await saveSetting(sb, 'story_interest_weight', Math.min(90, Number(v.weight) || 0)); }
      else await saveSetting(sb, 'marketing_limits', { day: Number(v.day) || 0, week: Number(v.week) || 0 });
      toast.success('تم الحفظ');
    } catch (e) { toast.error(errorMessage(e)); }
    setBusy(false);
  }
  if (loading && !data) return <Skeleton className="mb-6 h-40" />;
  return (
    <section className="card mb-6 space-y-3 p-5">
      <h2 className="flex items-center gap-2 font-bold"><SlidersHorizontal className="h-5 w-5 text-brand-600" /> {only === 'story' ? 'سعر الاستوري وترتيبه' : 'حدود العروض لكل عميل'}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {only === 'story' ? <>{f('price', 'سعر 30 يومًا (ر.ي)', '0 = لا يستطيع التاجر الطلب بنفسه')}{f('weight', 'وزن اهتمام العميل % (0–90)', '0 = الأحدث أولًا للجميع. الباقي للحداثة حتى لا يرى العميل نوعًا واحدًا')}</>
          : <>{f('day', 'أقصى عدد في اليوم')}{f('week', 'أقصى عدد في الأسبوع', 'لا تشمل إشعارات الطلبات والخدمة')}</>}
      </div>
      <Button loading={busy} onClick={save}>حفظ</Button>
    </section>
  );
}
