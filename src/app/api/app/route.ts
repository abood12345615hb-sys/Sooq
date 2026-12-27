import { connection, NextResponse } from 'next/server';
import { getAppInfo } from '@/lib/app-release';

/** بيانات عامة: روابط التطبيقات وآخر إصدار. تقرأها الصفحات، وتقرأها قاعدة البيانات لتكتشف النسخة الجديدة */
export async function GET() {
  await connection();
  return NextResponse.json(await getAppInfo(), { headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' } });
}
