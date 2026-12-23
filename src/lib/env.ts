// قراءة متغيرات البيئة العامة مع فشل واضح عند غيابها
export const env = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!,
  supabaseKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  // الموقع الرسمي؛ يُغيَّر بالمتغير NEXT_PUBLIC_SITE_URL عند إضافة نطاق خاص
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL || (process.env.NODE_ENV === 'production' ? 'https://sooq-tau.vercel.app' : 'http://localhost:3000')).replace(/\/$/, ''),
};
if (!env.supabaseUrl || !env.supabaseKey) {
  throw new Error('NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY غير مضبوطة');
}
