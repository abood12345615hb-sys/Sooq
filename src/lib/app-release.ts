import 'server-only';
import { env } from '@/lib/env';
import { getPublicSupabase } from '@/lib/supabase/server';
import { cleanLinks, linksTag, type AppInfo, type AppLinks, type AppRelease } from '@/lib/app-links';

// المستودع عام، ورابط «آخر إصدار» ثابت لا يتغيّر مع النسخ
const LATEST = 'https://github.com/abood12345615hb-sys/sooq/releases/latest/download';
export const APK_URL = `${LATEST}/suoqi.apk`;

export async function getRelease(): Promise<AppRelease | null> {
  try {
    const r = await fetch(`${LATEST}/version.json`, { next: { revalidate: 120 }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return null;
    const v = (await r.json()) as Record<string, unknown>;
    if (!/^\d+(\.\d+){1,3}$/.test(String(v.version)) || !Number.isInteger(v.code) || !/^[0-9a-f]{64}$/.test(String(v.sha256))) return null;
    return { version: String(v.version), code: Number(v.code), size: Number(v.size) || 0, sha256: String(v.sha256), date: String(v.date ?? ''), notes: String(v.notes ?? '').slice(0, 300) };
  } catch { return null; }
}

export async function getLinks(): Promise<AppLinks> {
  const { data } = await getPublicSupabase().from('app_settings').select('value').eq('key', 'public_app_links').maybeSingle();
  return cleanLinks((data as { value: unknown } | null)?.value);
}

export async function getAppInfo(): Promise<AppInfo> {
  const [links, release] = await Promise.all([getLinks(), getRelease()]);
  return { links, release, qr: `${env.siteUrl}/get?v=${linksTag(links)}` };
}

/** هل صفحة المتجر موجودة فعلًا؟ رابط لتطبيق لم يُنشر بعد أو حُذف يعيد 404 فننتقل للبديل */
export async function storePageExists(url: string): Promise<boolean> {
  if (!url) return false;
  try {
    const r = await fetch(url, { method: 'GET', redirect: 'follow', next: { revalidate: 600 }, signal: AbortSignal.timeout(3500) });
    return r.status !== 404 && r.status !== 410;
  } catch { return true; } // تعذّر الفحص مؤقتًا: نثق بالرابط الذي وضعته الإدارة
}
