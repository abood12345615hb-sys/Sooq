'use client';
import { usePathname } from 'next/navigation';

/**
 * مسار الصفحة الحالية. عند تجديد النسخة المخزّنة للرئيسية على Vercel يصل المسار إلى الخادم «/index» بدل «/»،
 * فتُرسم الصفحة مختلفة عن المتصفح ويعيد React بناءها كاملة (يبطئها ويمسح الوضع الداكن). استخدم هذا بدل usePathname دائمًا.
 */
export function usePath() {
  const p = usePathname();
  return p === '/index' || !p ? '/' : p;
}
