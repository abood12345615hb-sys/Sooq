'use client';
import { getSupabase } from '@/lib/supabase/client';
import { loadPublicSettings } from '@/hooks/use-settings';
import { askNativePush, nativePush } from '@/lib/native-app';
import { errorMessage } from '@/lib/utils';


/** حالة الإذن في التطبيق أو المتصفح */
export function pushPermission(): 'granted' | 'denied' | 'default' {
  return nativePush()?.pushState?.() ?? (typeof Notification !== 'undefined' ? Notification.permission : 'denied');
}
export function pushSupported() {
  return !!nativePush() || typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

async function loadConfig(): Promise<NonNullable<Awaited<ReturnType<typeof loadPublicSettings>>['firebase']> | null> {
  const c = (await loadPublicSettings()).firebase;
  return c?.enabled && c.apiKey && c.projectId && c.messagingSenderId && c.appId && c.vapidKey ? c : null;
}

const TOKEN_KEY = 'sawqy-push-token';

/** يطلب الإذن ويسجّل الجهاز في FCM ثم يحفظ الرمز في حساب المستخدم */
export async function enablePush(): Promise<{ ok: boolean; message: string }> {
  if (!pushSupported()) return { ok: false, message: 'هذا المتصفح لا يدعم إشعارات الجهاز' };
  if (nativePush()) return enableNative();
  const cfg = await loadConfig();
  if (!cfg) return { ok: false, message: 'إشعارات الجهاز غير مفعّلة حاليًا' };
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, message: 'لم يُمنح إذن الإشعارات. فعّله من إعدادات المتصفح' };
  const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;
  const [{ initializeApp, getApps }, { getMessaging, getToken, isSupported }] = await Promise.all([import('firebase/app'), import('firebase/messaging')]);
  if (!(await isSupported())) return { ok: false, message: 'هذا المتصفح لا يدعم Firebase Messaging' };
  const app = getApps()[0] ?? initializeApp({ apiKey: cfg.apiKey, authDomain: cfg.authDomain || undefined, projectId: cfg.projectId, messagingSenderId: cfg.messagingSenderId, appId: cfg.appId });
  const token = await getToken(getMessaging(app), { vapidKey: cfg.vapidKey, serviceWorkerRegistration: reg });
  if (!token) return { ok: false, message: 'تعذّر الحصول على رمز الجهاز' };
  const ua = navigator.userAgent;
  const { error } = await getSupabase().rpc('register_push_token', { p_token: token, p_platform: /Android/i.test(ua) ? 'android' : /iPhone|iPad/i.test(ua) ? 'ios' : 'web', p_ua: ua.slice(0, 300) });
  if (error) return { ok: false, message: error.message };
  try { localStorage.setItem(TOKEN_KEY, token); } catch { /* ignore */ }
  return { ok: true, message: 'تم تفعيل إشعارات الجهاز ✅' };
}

async function enableNative(): Promise<{ ok: boolean; message: string }> {
  const r = await askNativePush();
  if (!r.granted || !r.device) return { ok: false, message: 'لم يُمنح إذن الإشعارات. فعّله من إعدادات الهاتف ← التطبيقات ← سوقي' };
  const sb = getSupabase();
  // فوري عبر Firebase إن كان مهيأً في التطبيق، وإلا يسأل التطبيق الخادم دوريًا وهو مغلق
  const { error } = r.fcm ? await sb.rpc('register_push_token', { p_token: r.fcm, p_platform: 'android', p_ua: navigator.userAgent.slice(0, 300) }) : await sb.rpc('register_app_device', { p_token: r.device });
  if (error) return { ok: false, message: errorMessage(error) };
  try { localStorage.setItem(TOKEN_KEY, r.fcm ?? `device:${r.device}`); } catch { /* ignore */ }
  return { ok: true, message: 'تم تفعيل إشعارات الجهاز' };
}

export async function disablePush() {
  let token: string | null = null;
  try { token = localStorage.getItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
  if (token?.startsWith('device:')) await getSupabase().rpc('unregister_app_device', { p_token: token.slice(7) });
  else if (token) await getSupabase().rpc('unregister_push_token', { p_token: token });
  if (nativePush()) { nativePush()!.disablePush?.(); return; }
  try {
    const { getApps } = await import('firebase/app');
    const { getMessaging, deleteToken } = await import('firebase/messaging');
    if (getApps()[0]) await deleteToken(getMessaging(getApps()[0]));
  } catch { /* ignore */ }
}

export function pushEnabledLocally() {
  try { return pushPermission() === 'granted' && !!localStorage.getItem(TOKEN_KEY); } catch { return false; }
}
