'use client';
/* eslint-disable @next/next/no-img-element */
import { useMoney } from '@/hooks/use-settings';
import Link from 'next/link';
import { usePath } from '@/hooks/use-path';
import { ShoppingCart } from 'lucide-react';
import { useCartStore } from '@/stores/cart-store';
import { useSession } from '@/hooks/use-session';
import { formatNumber } from '@/lib/format';

/** الصفحات التي يظهر فيها شريط السلة العائم (صفحة المنتج والسلة والدفع لها أزرارها) */
const SHOW_ON = [/^\/$/, /^\/search/, /^\/c\//, /^\/s\//, /^\/categories/, /^\/stores/, /^\/trending/];

export function CartFloat() {
  const money = useMoney();
  const path = usePath();
  const count = useCartStore((s) => s.count);
  const guest = useCartStore((s) => s.guest);
  const visible = count > 0 && SHOW_ON.some((r) => r.test(path));
  const { user, loading } = useSession();
  const serverTotal = useCartStore((s) => s.total);
  // المجموع بعد خصم المتجر وقبل التوصيل: يصل مع كل تحديث للسلة بلا طلب إضافي
  const total = loading ? undefined : user ? serverTotal : guest.reduce((s, g) => s + g.price * g.qty, 0);
  const thumbs = guest.filter((g) => g.image).slice(0, 3);

  if (!visible) return null;
  return (
    <div className="cart-float animate-slide-up pointer-events-none fixed inset-x-3 z-30 flex justify-center md:inset-x-0">
          <div className="pointer-events-auto flex h-16 w-full md:w-[560px] items-center gap-3 rounded-[22px] bg-ink dark:bg-slate-200 dark:ring-1 dark:ring-line pl-2 pr-3 text-white shadow-float md:h-[72px] md:pr-4">
            {thumbs.length ? (
              <span className="flex">
                {thumbs.map((g) => (
                  <span key={g.offer_id} className="-ml-2.5 h-10 w-10 overflow-hidden rounded-xl border-2 border-ink bg-white first:ml-0 md:h-11 md:w-11">
                    <img src={g.image!} alt="" className="h-full w-full object-cover" />
                  </span>
                ))}
              </span>
            ) : (
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-snow/10"><ShoppingCart className="h-5 w-5" /></span>
            )}
            <p className="min-w-0 flex-1 leading-snug" aria-live="polite">
              <span className="block truncate text-xs text-white/75">{formatNumber(count)} {count === 1 ? 'منتج' : 'منتجات'} في سلتك<span className="hidden md:inline"> · الدفع مرة واحدة</span></span>
              {total === undefined
                ? <span className="mt-1 block h-4 w-24 animate-pulse rounded bg-snow/15" />
                : total !== null && <span className="block truncate text-base font-bold text-white"><span className="text-xs font-normal text-white/75">المجموع </span>{money(total)}</span>}
            </p>
            <Link href="/cart" className="flex h-11 shrink-0 items-center rounded-2xl bg-brand-500 px-4 text-sm font-medium transition hover:bg-brand-400 md:h-12 md:px-6">عرض السلة</Link>
          </div>
    </div>
  );
}
