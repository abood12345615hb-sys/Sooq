'use client';
import { useEffect, useState } from 'react';
import { CircleCheck } from 'lucide-react';
import { installedCode } from '@/lib/app-device';

/**
 * نهاية الدخول بحساب Google لمن بدأ من تطبيق أندرويد: نحن الآن في متصفح الهاتف، ورمز الدخول لا يعمل إلا داخل التطبيق
 * (المفتاح المكمّل له محفوظ هناك)، فنعيده إليه. الرمز وحده لا يفيد أي تطبيق آخر.
 */
export default function AuthReturn() {
  const [link, setLink] = useState<string | null>(null);
  useEffect(() => {
    const q = location.search;
    if (installedCode() !== null) { location.replace(`/auth/callback${q}`); return; } // فتح أندرويد الرابط داخل التطبيق مباشرة
    const url = `intent://auth/callback${q}#Intent;scheme=suoqi;package=com.suoqi.app;end`;
    history.replaceState(null, '', '/auth/return');
    setLink(url); location.href = url;
  }, []);
  return (
    <div className="space-y-5 text-center">
      <CircleCheck className="mx-auto h-16 w-16 text-brand-500" />
      <h1 className="text-2xl font-bold">ارجع إلى تطبيق سوقي لإكمال الدخول</h1>
      <p className="text-ink-soft">إن لم يفتح التطبيق وحده فاضغط الزر.</p>
      {link && <a href={link} className="flex h-14 items-center justify-center rounded-2xl bg-accent-500 text-base font-bold text-white">فتح التطبيق</a>}
    </div>
  );
}
