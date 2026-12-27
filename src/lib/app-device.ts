export type Device = 'android' | 'ios' | 'desktop';
const APP_KEY = 'sawqy-app-code';

export function device(): Device {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  return /Android/i.test(ua) ? 'android' : 'desktop';
}
/** رقم نسخة تطبيق أندرويد المفتوح الآن (يرسله التطبيق في رابط البداية)، أو null */
export function installedCode(): number | null {
  try {
    const q = new URLSearchParams(location.search);
    if (q.get('source') === 'app' && /^\d{1,9}$/.test(q.get('v') ?? '')) sessionStorage.setItem(APP_KEY, q.get('v')!);
    return Number(sessionStorage.getItem(APP_KEY)) || null;
  } catch { return null; }
}
/** داخل التطبيق أو نسخة الآيفون المثبتة: لا نعرض التنزيل */
export function insideApp() {
  return installedCode() !== null || matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
}
