import 'server-only';
import { NextResponse } from 'next/server';
import { env } from '@/lib/env';
import { relayAuthorized } from '@/lib/relay-auth';
import { embedImage, VISION_MODEL, VisionUnavailable } from '@/lib/vision';

/**
 * فهرسة صور المنتجات الجديدة: تستدعيه قاعدة البيانات كل دقيقة (private.image_index_tick) بالسر المشترك نفسه المستخدم للإشعارات،
 * وتقرأ البصمات من الاستجابة. لا يحتاج الموقع إلى مفتاح service_role.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const HOSTS = new Set([new URL(env.supabaseUrl).host, 'images.unsplash.com']);
const MAX_BYTES = 12 * 1024 * 1024;
type Job = { id: string; url: string };

async function load(url: string) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !HOSTS.has(u.host)) throw new Error('host');
  const r = await fetch(u, { signal: AbortSignal.timeout(12_000), redirect: 'error' });
  if (!r.ok) throw new Error(`http ${r.status}`);
  if (Number(r.headers.get('content-length') ?? 0) > MAX_BYTES) throw new Error('size');
  const b = Buffer.from(await r.arrayBuffer());
  if (b.length > MAX_BYTES) throw new Error('size');
  return b;
}

export async function POST(req: Request) {
  if (!relayAuthorized(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { images?: unknown } | null;
  const jobs = (Array.isArray(body?.images) ? body.images : [])
    .filter((j): j is Job => typeof j?.id === 'string' && typeof j?.url === 'string').slice(0, 10);
  const results: { id: string; url: string; v?: string; error?: string }[] = [];
  for (const { id, url } of jobs) {
    try {
      results.push({ id, url, v: `[${(await embedImage(await load(url))).join(',')}]` });
    } catch (e) {
      // عطل النموذج يخص الدفعة كلها: نعيد 503 لتُعاد المحاولة دون احتساب فشل على الصور
      if (e instanceof VisionUnavailable) return NextResponse.json({ error: e.message }, { status: 503 });
      results.push({ id, url, error: String((e as Error).message ?? e).slice(0, 80) });
    }
  }
  return NextResponse.json({ model: VISION_MODEL, results });
}
