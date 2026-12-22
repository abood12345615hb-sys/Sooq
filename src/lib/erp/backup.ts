import type { Storage } from './storage.ts';
import type { Op } from './types.ts';

const MAGIC = new Uint8Array([0x53, 0x51, 0x45, 0x31]); // "SQE1"
const enc = new TextEncoder(), dec = new TextDecoder();

async function key(password: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt as BufferSource, iterations: 210000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** يصدّر كل العمليات (مع حالة المزامنة) كملف JSON، مشفّر اختياريًا بكلمة مرور */
export async function exportBackup(s: Storage, opts: { password?: string } = {}): Promise<Uint8Array> {
  const recs = await s.allRecords();
  const json = enc.encode(JSON.stringify({ v: 1, exported_at: new Date().toISOString(), ops: recs.map((r) => ({ ...r.op, _synced: r.synced })) }));
  if (!opts.password) return json;
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, await key(opts.password, salt), json as BufferSource));
  const out = new Uint8Array(MAGIC.length + 16 + 12 + ct.length);
  out.set(MAGIC); out.set(salt, 4); out.set(iv, 20); out.set(ct, 32);
  return out;
}

async function decode(data: Uint8Array, password?: string): Promise<{ v: number; ops: (Op & { _synced?: boolean })[] }> {
  const encrypted = MAGIC.every((b, i) => data[i] === b);
  let bytes = data;
  if (encrypted) {
    if (!password) throw new Error('الملف مشفّر؛ أدخل كلمة المرور');
    try { bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(20, 32) }, await key(password, data.slice(4, 20)), data.slice(32))); }
    catch { throw new Error('كلمة المرور غير صحيحة أو الملف تالف'); }
  }
  let j: any;
  try { j = JSON.parse(dec.decode(bytes)); } catch { throw new Error('ملف النسخة الاحتياطية غير صالح'); }
  if (j?.v !== 1 || !Array.isArray(j.ops)) throw new Error('إصدار نسخة غير مدعوم');
  return j;
}

/**
 * merge: يضيف ما ليس موجودًا (آمن للتكرار).
 * replace: يعيد هذا الجهاز لحالة النسخة ثم يعيد المزامنة؛ لا يمس الخادم أبدًا.
 */
export async function importBackup(s: Storage, data: Uint8Array, mode: 'merge' | 'replace', opts: { password?: string } = {}): Promise<{ added: number }> {
  const j = await decode(data, opts.password);
  if (mode === 'replace') { await s.clear(); }
  let added = 0;
  for (const o of j.ops) {
    const { _synced, ...op } = o;
    added += await s.putOps([op as Op], !!_synced);
  }
  if (mode === 'replace') await s.setMeta('pull_seq', '0'); // يُعاد جلب عمليات الخادم الأحدث
  return { added };
}
