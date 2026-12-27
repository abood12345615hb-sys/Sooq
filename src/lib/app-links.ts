/** روابط التطبيقات التي تضبطها الإدارة (public_app_links) وآخر إصدار منشور من GitHub */
export type AppLinks = { play: string; appstore: string; external: string };
export type AppRelease = { version: string; code: number; size: number; sha256: string; date: string; notes: string };
/** pending: لم تصل البيانات بعد؛ الزر يعمل لأن الخادم هو من يحدد الوجهة */
export type AppInfo = { links: AppLinks; release: AppRelease | null; qr: string; pending?: boolean };

export const LINK_RULES = {
  play: /^https:\/\/play\.google\.com\/store\/apps\/details\?id=[A-Za-z0-9._]{3,150}(&[A-Za-z0-9_=&.%-]{0,200})?$/,
  appstore: /^https:\/\/apps\.apple\.com\/[A-Za-z0-9._~\/?=&%-]{3,300}$/,
  external: /^https:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:\d+)?(\/[^\s"'<>\\]*)?$/,
} as const;

export function cleanLinks(v: unknown): AppLinks {
  const o = (v ?? {}) as Partial<Record<keyof AppLinks, unknown>>;
  const pick = (k: keyof AppLinks) => (typeof o[k] === 'string' && LINK_RULES[k].test(o[k] as string) ? (o[k] as string) : '');
  return { play: pick('play'), appstore: pick('appstore'), external: pick('external') };
}

/** بصمة قصيرة للروابط: تتغيّر مع أي تعديل فيتجدد الرمز، والرموز المطبوعة سابقًا تبقى تعمل لأنها تفتح الصفحة نفسها */
export function linksTag(l: AppLinks) {
  let h = 2166136261;
  for (const c of `${l.play}|${l.appstore}|${l.external}`) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

// هنا لا في ملف «use client»: تستدعيهما صفحة التنزيل على الخادم أيضًا
export const sizeText = (b: number) => `${(b / 1048576).toFixed(1)} ميجابايت`;
export const dateText = (d: string) => (d ? new Intl.DateTimeFormat('ar-YE-u-nu-latn', { dateStyle: 'medium', timeZone: 'Asia/Aden' }).format(new Date(d)) : '');
