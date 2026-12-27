export type Device = 'android' | 'ios' | 'desktop';
const APP_KEY = 'sawqy-app-code';

export function device(): Device {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  return /Android/i.test(ua) ? 'android' : 'desktop';
}
/** رقم نسخة تطبيق أندرويد المفتوح الآن (يعرّف التطبيق نفسه في اسم المتصفح)، أو null */
export function installedCode(): number | null {
  const ua = /SuoqiApp\/(\d{1,9})/.exec(navigator.userAgent);
  if (ua) return Number(ua[1]);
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
/** هل تطبيق سوقي مثبّت على هذا الجهاز؟ (Chrome على أندرويد يجيب بعد التحقق من ارتباط التطبيق بالموقع؛ الآيفون لا يتيح معرفة ذلك) */
export async function appInstalled(): Promise<boolean> {
  const n = navigator as { getInstalledRelatedApps?: () => Promise<unknown[]> };
  if (!n.getInstalledRelatedApps) return false;
  try {
    return await Promise.race([n.getInstalledRelatedApps().then((l) => l.length > 0), new Promise<boolean>((r) => setTimeout(() => r(false), 1500))]);
  } catch { return false; }
}
