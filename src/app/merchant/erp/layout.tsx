'use client';
import { Lock } from 'lucide-react';
import { useMerchant } from '@/hooks/use-merchant';
import { ErpProvider, useErp } from '@/hooks/use-erp';
import { ErpBanner, ErpTabs, LEGAL } from '@/components/erp/ui';
import { EmptyState, Skeleton } from '@/components/ui/misc';

function Gate({ children }: { children: React.ReactNode }) {
  const e = useErp();
  if (!e.ready) return <Skeleton className="h-64" />;
  if (e.status && !e.readable) {
    return <EmptyState icon={<Lock />} title="«محلي» غير مفعّل لمتجرك" text="هذه ميزة ضمن الخطط المدفوعة. تواصل مع إدارة سوقي لتفعيلها أو الاشتراك في خطة تتضمنها." />;
  }
  return <>{children}</>;
}

export default function ErpLayout({ children }: { children: React.ReactNode }) {
  const { can } = useMerchant();
  if (!can('erp')) return <EmptyState icon={<Lock />} title="لا تملك صلاحية «محلي»" text="اطلب من مالك المتجر إضافة صلاحية «محلي» لحسابك من صفحة الفريق." />;
  return (
    <ErpProvider>
      <ErpTabs />
      <ErpBanner />
      <Gate>{children}</Gate>
      <p className="mt-8 text-center text-xs text-ink-muted print:hidden">{LEGAL}</p>
    </ErpProvider>
  );
}
