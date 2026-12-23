/* عامل خدمة «محلي»: يتيح فتح نظام إدارة المحل بدون إنترنت.
   النطاق: /merchant/erp/ فقط. لا يخزّن أي رد من Supabase ولا بيانات المنصة. */
const VERSION = 'erp-v1';
const SHELL = VERSION + '-shell';
const ASSETS = VERSION + '-assets';
const PAGES = ['/merchant/erp', '/merchant/erp/pos', '/merchant/erp/stock', '/merchant/erp/purchases', '/merchant/erp/expenses',
  '/merchant/erp/parties', '/merchant/erp/reports', '/merchant/erp/transfer', '/merchant/erp/backup'];

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('erp-') && !k.startsWith(VERSION)) await caches.delete(k);
  await self.clients.claim();
})()));

async function cacheAssetsOf(html) {
  const urls = new Set(html.match(/\/_next\/static\/[^"'\s\\)]+/g) || []);
  const c = await caches.open(ASSETS);
  await Promise.all([...urls].map(async (u) => { if (!(await c.match(u))) { try { const r = await fetch(u); if (r.ok) await c.put(u, r); } catch (_) {} } }));
  return [...urls].map((u) => u.split('?')[0]);
}

async function precache() {
  const c = await caches.open(SHELL);
  const used = new Set(); let complete = true;
  for (const p of PAGES) {
    try {
      const r = await fetch(p, { credentials: 'same-origin', headers: { 'x-erp-precache': '1' } });
      // لا نخزّن إعادة توجيه لصفحة الدخول
      if (r.ok && !r.redirected) { const copy = r.clone(); await c.put(p, copy); (await cacheAssetsOf(await r.text())).forEach((u) => used.add(u)); }
      else complete = false;
    } catch (_) { complete = false; /* غير متصل: نكتفي بما هو مخزّن */ }
  }
  // بعد حفظ كل الصفحات بنجاح: حذف ملفات الإصدارات القديمة حتى لا تمتلئ ذاكرة الجهاز (الخطوط والصور تبقى)
  if (!complete || !used.size) return;
  const a = await caches.open(ASSETS);
  for (const req of await a.keys()) {
    const path = new URL(req.url).pathname;
    if (!path.startsWith('/_next/static/media/') && !used.has(path)) await a.delete(req);
  }
}

self.addEventListener('message', (e) => { if (e.data === 'precache') e.waitUntil(precache()); });

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase وغيره: لا نتدخل

  // ملفات التطبيق الثابتة: من الذاكرة أولًا
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith((async () => {
      const c = await caches.open(ASSETS);
      const hit = await c.match(req);
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok) c.put(req, r.clone());
      return r;
    })());
    return;
  }

  // تنقّل صفحات النظام: الشبكة أولًا ثم النسخة المخزّنة
  if (req.mode === 'navigate' && (url.pathname === '/merchant/erp' || url.pathname.startsWith('/merchant/erp/'))) {
    event.respondWith((async () => {
      const c = await caches.open(SHELL);
      try {
        const r = await fetch(req);
        if (r.ok && !r.redirected && PAGES.includes(url.pathname)) c.put(url.pathname, r.clone());
        return r;
      } catch (_) {
        const hit = (await c.match(url.pathname)) || (await c.match('/merchant/erp'));
        if (hit) return hit;
        return new Response('<meta charset="utf-8"><body dir="rtl" style="font-family:sans-serif;padding:2rem">لا يوجد اتصال، وصفحة «محلي» لم تُحفظ بعد على هذا الجهاز. افتحها مرة واحدة وأنت متصل.</body>', { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });
      }
    })());
  }
});
