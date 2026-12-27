import { NextResponse } from 'next/server';
import { env } from '@/lib/env';
import { APK_URL, getLinks, getRelease, storePageExists } from '@/lib/app-release';

/** زر أندرويد: Google Play إن كان منشورًا فيه، وإلا يبدأ تنزيل الملف مباشرة دون أي صفحة */
export async function GET(req: Request) {
  const direct = new URL(req.url).searchParams.has('file');
  const links = await getLinks();
  let to = `${env.siteUrl}/download`;
  if (!direct && links.play && (await storePageExists(links.play))) to = links.play;
  else if (await getRelease()) to = APK_URL;
  else if (links.external) to = links.external;
  return NextResponse.redirect(to, { status: 302, headers: { 'Cache-Control': 'no-store' } });
}
