import { connection, NextResponse } from 'next/server';
import { env } from '@/lib/env';
import { getLinks, storePageExists } from '@/lib/app-release';

/** زر آيفون: App Store إن كان منشورًا فيه، وإلا خطوات إضافة نسخة الويب للشاشة الرئيسية (لا تسمح Apple بتنزيل مباشر) */
export async function GET() {
  await connection();
  const { appstore } = await getLinks();
  const to = appstore && (await storePageExists(appstore)) ? appstore : `${env.siteUrl}/download?ios=1`;
  return NextResponse.redirect(to, { status: 302, headers: { 'Cache-Control': 'no-store' } });
}
