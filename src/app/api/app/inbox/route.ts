import { NextResponse } from 'next/server';
import { getPublicSupabase } from '@/lib/supabase/server';

/** يسأل عنه تطبيق أندرويد دوريًا وهو مغلق. الرمز في الجسم لا في الرابط حتى لا يظهر في السجلات */
export async function POST(req: Request) {
  const token = (await req.text()).trim();
  if (!/^[0-9a-f]{64}$/.test(token)) return NextResponse.json({ known: false, items: [] }, { status: 400 });
  const { data, error } = await getPublicSupabase().rpc('app_inbox', { p_token: token });
  if (error) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });
}
