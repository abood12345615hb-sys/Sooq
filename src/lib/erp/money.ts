import { NUM_LOCALE } from '@/lib/format';

/** تقريب مالي (خانتان) وكمي (ثلاث خانات) بدون أخطاء الفاصلة العائمة الشائعة */
export const r2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;
export const r3 = (n: number): number => Math.round((n + Number.EPSILON) * 1000) / 1000;
export const fmtMoney = (n: number): string => r2(n).toLocaleString(NUM_LOCALE, { maximumFractionDigits: 2 });
export const fmtQty = (n: number): string => r3(n).toLocaleString(NUM_LOCALE, { maximumFractionDigits: 3 });
