import type { ProductCardData } from '@/lib/types';

export type ImageMatch = ProductCardData & { score: number };
export type ImageSearchResult = { exact: ImageMatch[]; similar: ImageMatch[] };

const MAX_SIDE = 768; // كافٍ للنموذج، ويجعل الرفع خفيفًا على الشبكات البطيئة
const MAX_FILE = 25 * 1024 * 1024;

/** يصغّر الصورة ويحوّلها إلى JPEG في الجهاز (يُزيل بيانات الموقع EXIF أيضًا) */
export async function prepareImage(file: File): Promise<Blob> {
  if (file.type && !file.type.startsWith('image/')) throw new Error('اختر ملف صورة');
  if (file.size > MAX_FILE) throw new Error('الصورة كبيرة جدًا');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => { throw new Error('تعذّر فتح الصورة، جرّب صورة JPG أو PNG'); });
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = c.getContext('2d');
    if (!g) throw new Error('تعذّرت معالجة الصورة');
    g.fillStyle = '#fff'; // خلفية بيضاء للصور الشفافة
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('تعذّرت معالجة الصورة'))), 'image/jpeg', 0.88));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function searchByImage(blob: Blob, signal?: AbortSignal): Promise<ImageSearchResult> {
  const r = await fetch('/api/image-search', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob, signal });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.error ?? 'تعذّر البحث بالصورة، حاول مجددًا');
  return j as ImageSearchResult;
}
