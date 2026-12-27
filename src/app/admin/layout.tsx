'use client';
import Link from 'next/link';
import { usePath } from '@/hooks/use-path';
import { BarChart3, Store, PackageCheck, ShoppingCart, Users, FolderTree, LayoutTemplate, TicketPercent, Wallet, Settings, MessageSquare, ScrollText, ShieldAlert, ShieldCheck, CircleDashed, Activity, BadgeDollarSign, BellRing, Truck, Gift, Megaphone, LifeBuoy, Calculator, Globe, Link2, ReceiptText, Smartphone } from 'lucide-react';
import { DashboardShell } from '@/components/dashboard/shell';
import { useSession } from '@/hooks/use-session';
import { Skeleton, EmptyState } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { ROLE_LABEL } from '@/lib/status';

const nav = [
  { href: '/admin', label: 'نظرة عامة', icon: BarChart3 },
  { href: '/admin/ops', label: 'غرفة العمليات', icon: Activity },
  { href: '/admin/orders', label: 'الطلبات والعمليات', icon: ShoppingCart },
  { href: '/admin/global', label: 'الطلبات العالمية', icon: Globe },
  { href: '/admin/payments', label: 'تأكيد المدفوعات', icon: BadgeDollarSign },
  { href: '/admin/requests', label: 'طلبات دفع المتاجر', icon: ReceiptText },
  { href: '/admin/logistics', label: 'اللوجستيات والمندوبون', icon: Truck },
  { href: '/admin/stores', label: 'المتاجر', icon: Store },
  { href: '/admin/stories', label: 'اشتراكات الاستوري', icon: CircleDashed },
  { href: '/admin/catalog', label: 'مراجعة المنتجات', icon: PackageCheck },
  { href: '/admin/users', label: 'المستخدمون والأدوار', icon: Users },
  { href: '/admin/taxonomy', label: 'التصنيفات والعلامات', icon: FolderTree },
  { href: '/admin/content', label: 'المحتوى والبانرات', icon: LayoutTemplate },
  { href: '/admin/app', label: 'تطبيق الجوال', icon: Smartphone },
  { href: '/admin/campaigns', label: 'روابط الحملات', icon: Link2 },
  { href: '/admin/promotions', label: 'كوبونات المنصة', icon: TicketPercent },
  { href: '/admin/loyalty', label: 'النقاط والمكافآت', icon: Gift },
  { href: '/admin/ads', label: 'الإعلانات الممولة', icon: Megaphone },
  { href: '/admin/erp', label: 'محلي (إدارة المحل)', icon: Calculator },
  { href: '/admin/finance', label: 'المالية والتسويات', icon: Wallet },
  { href: '/admin/reviews', label: 'التقييمات', icon: MessageSquare },
  { href: '/admin/support', label: 'الدعم والأسئلة', icon: LifeBuoy },
  { href: '/admin/broadcasts', label: 'الإشعارات الجماعية', icon: Megaphone },
  { href: '/admin/notifications', label: 'إشعارات واتساب و SMS', icon: BellRing },
  { href: '/admin/settings', label: 'الشحن والإعدادات', icon: Settings },
  { href: '/admin/audit', label: 'سجل التدقيق', icon: ScrollText },
];

const CONTENT_PAGES = ['/admin/content', '/admin/campaigns', '/admin/broadcasts'];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { loading, isStaff, isContent, ctx } = useSession();
  const path = usePath();
  if (loading) return <div className="p-8"><Skeleton className="h-96" /></div>;
  // مسؤول المحتوى يرى صفحات الحملات فقط (والخادم يمنع ما عداها أصلًا)
  const items = isStaff ? nav : nav.filter((n) => CONTENT_PAGES.includes(n.href));
  if (!isStaff && !(isContent && CONTENT_PAGES.includes(path))) return <div className="container py-16"><EmptyState icon={<ShieldAlert />} title="غير مصرح" text="هذه الصفحة لفريق إدارة المنصة فقط." action={<Link href="/"><Button>العودة للرئيسية</Button></Link>} /></div>;
  const needsMfa = ctx?.mfa.enrolled && ctx.mfa.aal !== 'aal2';
  // عند تفعيل «إلزام التحقق الثنائي» تُحجب اللوحة كليًا عن أي جلسة إدارية لم تكمل aal2 (والخادم يرفض الإجراءات أصلًا)
  if (ctx?.mfa.required && ctx.mfa.aal !== 'aal2') {
    return <div className="container py-16"><EmptyState icon={<ShieldAlert />} title="التحقق الثنائي إلزامي" text={ctx.mfa.enrolled ? 'أدخل رمز التطبيق في صفحة الأمان للوصول إلى لوحة الإدارة.' : 'فعّل التحقق الثنائي لحسابك أولًا ثم أعد تسجيل الدخول.'} action={<Link href="/account/security"><Button>إعدادات الأمان</Button></Link>} /></div>;
  }
  return (
    <DashboardShell title="لوحة الإدارة" nav={items} accent="from-slate-900 to-brand-900" header={
      <>
        <span className="flex items-center gap-2 font-bold"><ShieldCheck className="h-5 w-5 text-brand-600" /> {ctx?.profile.full_name}</span>
        <span className="hidden text-xs text-ink-muted sm:inline">{ctx?.roles.map((r) => ROLE_LABEL[r]).join('، ')}</span>
      </>
    }>
      {!ctx?.mfa.enrolled && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl bg-orange-50 p-4 text-sm text-orange-800 ring-1 ring-orange-200">
          <ShieldAlert className="h-5 w-5" /> لحماية المنصة، فعّل التحقق الثنائي لحسابك الإداري.
          <Link href="/account/security" className="mr-auto font-bold underline">تفعيل الآن</Link>
        </div>
      )}
      {needsMfa && <div className="mb-6 rounded-2xl bg-red-50 p-4 text-sm text-red-700">جلستك الحالية لم تُكمل التحقق الثنائي؛ <Link href="/account/security" className="font-bold underline">أدخل الرمز الآن</Link> لتنفيذ الإجراءات الإدارية.</div>}
      {children}
    </DashboardShell>
  );
}
