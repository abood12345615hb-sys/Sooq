// ينزّل نموذج البحث بالصورة قبل البناء، من إصدار مثبّت، ويتحقق من SHA-256.
// لا يُحفظ النموذج في المستودع لأن حجمه كبير. فشل التنزيل لا يوقف البناء: يعمل المتجر كله ويتعطل البحث بالصورة فقط حتى البناء التالي.
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const m = JSON.parse(await readFile(path.join(root, 'models/vision.json'), 'utf8'));
const target = path.join(root, 'models', m.file);
const cache = path.join(root, '.next/cache/vision', m.file); // Vercel يحتفظ بهذا المجلد بين عمليات البناء
const sha = (b) => createHash('sha256').update(b).digest('hex');
const valid = async (f) => !!(await stat(f).catch(() => null)) && sha(await readFile(f)) === m.sha256;

if (await valid(target)) {
  console.log(`[vision] ${m.file} موجود وصحيح`);
} else if (await valid(cache)) {
  await copyFile(cache, target);
  console.log('[vision] استُعيد النموذج من ذاكرة البناء');
} else {
  let done = false;
  for (let i = 1; i <= 3 && !done; i++) {
    try {
      const r = await fetch(m.source, { signal: AbortSignal.timeout(180_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const b = Buffer.from(await r.arrayBuffer());
      if (sha(b) !== m.sha256) throw new Error('SHA-256 غير مطابق');
      await writeFile(`${target}.tmp`, b);
      await rename(`${target}.tmp`, target);
      console.log(`[vision] تم تنزيل ${m.file} (${(b.length / 1e6).toFixed(1)}MB)`);
      done = true;
    } catch (e) { console.warn(`[vision] المحاولة ${i} فشلت: ${e.message}`); }
  }
  if (!done) console.warn('[vision] ⚠️ تعذّر تنزيل النموذج: البحث بالصورة لن يعمل في هذا الإصدار. أعد البناء لاحقًا.');
}
if (await valid(target)) {
  await mkdir(path.dirname(cache), { recursive: true });
  if (!(await valid(cache))) await copyFile(target, cache);
}
