import 'server-only';
import { NextResponse } from 'next/server';
import { embedImage, VisionUnavailable } from '@/lib/vision';
import { getPublicSupabase } from '@/lib/supabase/server';
import type { ImageSearchResult } from '@/lib/image-search';

/** البحث بالصورة: يستقبل JPEG مصغّرًا، يحوّله إلى بصمة، ويقارنه بمنتجات المتاجر. لا تُحفظ الصورة. */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

class SearchFailed extends Error {}
const MAX_BYTES = 2 * 1024 * 1024;
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

// حد بسيط لكل عنوان IP داخل النسخة الواحدة من الخادم: يخفف إساءة الاستخدام لأن كل بحث يستهلك معالجة
const hits = new Map<string, { n: number; t: number }>();
function limited(ip: string) {
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v.t > 60_000) hits.delete(k);
  const h = hits.get(ip);
  if (!h || now - h.t > 60_000) { hits.set(ip, { n: 1, t: now }); return false; }
  return ++h.n > 20;
}

export async function POST(req: Request) {
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return fail('طلب غير مسموح', 403);
  if (limited(req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown')) return fail('عمليات بحث كثيرة، انتظر دقيقة ثم حاول مجددًا', 429);
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BYTES) return fail('الصورة كبيرة جدًا', 413);
  const buf = Buffer.from(await req.arrayBuffer());
  if (!buf.length) return fail('لم تصل الصورة', 400);
  if (buf.length > MAX_BYTES) return fail('الصورة كبيرة جدًا', 413);

  const sb = getPublicSupabase();
  const vectors: string[] = [];
  const search = async (center?: number) => {
    vectors.push(`[${(await embedImage(buf, center)).join(',')}]`);
    const { data, error } = await sb.rpc('search_by_image', { p_embeddings: vectors });
    if (error) throw new SearchFailed(error.message);
    return data as ImageSearchResult;
  };
  try {
    let result = await search();
    // لا مطابق؟ غالبًا المنتج صغير وسط خلفية مزدحمة: نبحث أيضًا بوسط الصورة
    if (!result.exact.length) result = await search(0.65);
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    if (e instanceof VisionUnavailable) { console.error('[image-search]', e.message); return fail('البحث بالصورة غير متاح الآن، حاول بعد قليل', 503); }
    if (e instanceof SearchFailed) { console.error('[image-search] rpc', e.message); return fail('تعذّر البحث بالصورة، حاول مجددًا', 502); }
    return fail('تعذّرت قراءة الصورة، جرّب صورة أخرى', 422);
  }
}
