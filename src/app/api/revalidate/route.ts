import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { relayAuthorized } from '@/lib/relay-auth';

const ALLOWED = /^\/(?:[pcs]\/[A-Za-z0-9_-]{1,200}|stores|categories|grocery|gifts|global)?$/;

/** تستدعيه قاعدة البيانات عند تغيّر منتج أو متجر أو قسم، فتُحدَّث صفحاته المخزّنة وحدها */
export async function POST(req: Request) {
  if (!relayAuthorized(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { paths?: unknown } | null;
  const paths = Array.isArray(body?.paths) ? body.paths.filter((p): p is string => typeof p === 'string' && ALLOWED.test(p)).slice(0, 200) : [];
  paths.forEach((p) => revalidatePath(p));
  return NextResponse.json({ ok: true, count: paths.length });
}
