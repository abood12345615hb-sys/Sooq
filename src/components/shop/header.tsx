'use client';
import { useEffect, useState } from 'react';
import { FastLink as Link } from '@/components/ui/fast-link';
import { Bell, Boxes, Gift, Heart, LayoutDashboard, LogOut, MessageCircle, Package, ShieldCheck, ShoppingCart, Smartphone, Store, Truck, User } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { usePath } from '@/hooks/use-path';
import { ThemeButton } from '@/components/ui/theme-picker';
import { Logo } from './logo';
import { SearchBar } from './search-bar';
import { LocationPill } from './location-pill';
import { useCartStore } from '@/stores/cart-store';
import { useSession } from '@/hooks/use-session';
import { sellPath } from '@/lib/account-type';
import { disablePush } from '@/lib/push';
import { getSupabase } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';

/** شريط البحث يظهر في الرئيسية وصفحات الأقسام فقط */
const SEARCH_ON = [/^\/$/, /^\/categories(\/|$)/, /^\/c\//];

export function Header() {
  const path = usePath();
  const showSearch = SEARCH_ON.some((r) => r.test(path));
  const count = useCartStore((s) => s.count);
  const pulse = useCartStore((s) => s.pulse);
  const { user, ctx, isAdmin, isStaff, isMerchant, isSeller, isCourier, isHub, isContent } = useSession();
  const [scrolled, setScrolled] = useState(false);
  const [menu, setMenu] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  async function signOut() {
    // إلغاء ربط هذا الجهاز بالحساب قبل الخروج حتى لا تصله إشعارات صاحبه السابق
    await disablePush().catch(() => {});
    await getSupabase().auth.signOut();
    setMenu(false);
    router.push('/');
    router.refresh();
  }

  // حرف الألف وحده يشبه علامة «!»، فنعرض حرفين حينها
  const name = (ctx?.profile?.full_name || user?.email || '?').trim();
  const initial = /^[اأإآ]/.test(name) ? name.slice(0, 2) : name.slice(0, 1);

  return (
    <header className={cn('sticky top-0 z-40 border-b bg-white transition-[border-color,box-shadow]', scrolled ? 'border-line shadow-[0_6px_20px_-14px_rgba(13,43,44,.35)]' : 'border-transparent')}>
      <div className="container flex h-16 items-center gap-3 md:h-[84px] md:gap-5">
        <Logo height={40} className="md:hidden" />
        <Logo height={48} className="hidden md:flex" />
        <LocationPill className="hidden lg:flex" />
        <div className="hidden flex-1 md:block">
          {showSearch && <SearchBar />}
        </div>

        <nav className="mr-auto flex items-center gap-2 md:mr-0">
          {path === '/' && <ThemeButton />}
          {user && (
            <Link href="/account/notifications" className="relative grid h-11 w-11 place-items-center rounded-2xl bg-mist text-ink transition hover:bg-brand-50 md:h-12 md:w-12" aria-label="الإشعارات">
              <Bell className="h-5 w-5" />
              {!!ctx?.unread && <span className="absolute right-2.5 top-2.5 h-2.5 w-2.5 rounded-full bg-accent-500 ring-2 ring-mist" />}
            </Link>
          )}
          <Link href="/account/wishlist" className="hidden h-12 w-12 place-items-center rounded-2xl bg-mist text-ink transition hover:bg-brand-50 md:grid" aria-label="المفضلة">
            <Heart className="h-5 w-5" />
          </Link>
          <Link href="/cart" className="relative hidden h-12 w-12 place-items-center rounded-2xl bg-brand-500 text-white shadow-glow transition hover:bg-brand-600 md:grid" aria-label="السلة">
            <span key={pulse} className={cn('block', pulse > 0 && 'animate-bump')}><ShoppingCart className="h-5 w-5" /></span>
            {count > 0 && (
              <span key={count} className="absolute -left-1.5 -top-1.5 grid h-6 min-w-6 animate-pop-in place-items-center rounded-full bg-accent-500 px-1 text-[11px] font-bold text-white ring-2 ring-white">
                {count > 99 ? '99+' : count}
              </span>
            )}
          </Link>
          {user ? (
            <div className="relative">
              <button onClick={() => setMenu((v) => !v)} aria-expanded={menu}
                className="grid h-11 w-11 place-items-center rounded-full bg-gradient-to-br from-brand-400 to-brand-700 text-base font-semibold text-white md:h-12 md:w-12" aria-label="حسابي">
                {initial}
              </button>
              {menu && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setMenu(false)} />
                  <div className="animate-fade-in absolute left-0 z-20 mt-2 w-64 rounded-3xl border border-line bg-white p-2 shadow-lift">
                    <div className="border-b border-line px-3 pb-2.5 pt-1.5">
                      <p className="truncate text-sm font-semibold">{ctx?.profile?.full_name}</p>
                      <p className="truncate text-xs text-ink-muted" dir="ltr">{user.email}</p>
                    </div>
                    <MenuLink href="/account" icon={<User />} onClick={() => setMenu(false)}>حسابي</MenuLink>
                    <MenuLink href="/account/orders" icon={<Package />} onClick={() => setMenu(false)}>طلباتي</MenuLink>
                    <MenuLink href="/account/chats" icon={<MessageCircle />} onClick={() => setMenu(false)}>محادثاتي</MenuLink>
                    <MenuLink href="/account/rewards" icon={<Gift />} onClick={() => setMenu(false)}>نقاطي{ctx?.points ? ` (${ctx.points})` : ''}</MenuLink>
                    <MenuLink href="/download" icon={<Smartphone />} onClick={() => setMenu(false)}>تنزيل التطبيق</MenuLink>
                    {isCourier && <MenuLink href="/courier" icon={<Truck />} onClick={() => setMenu(false)}>تطبيق المندوب</MenuLink>}
                    {isHub && <MenuLink href="/hub" icon={<Boxes />} onClick={() => setMenu(false)}>مركز التجميع</MenuLink>}
                    {isMerchant && <MenuLink href="/merchant" icon={<Store />} onClick={() => setMenu(false)}>لوحة التاجر</MenuLink>}
                    {isSeller && !isMerchant && <MenuLink href={sellPath(user)} icon={<Store />} onClick={() => setMenu(false)}>افتح متجرك على سوقي</MenuLink>}
                    {(isAdmin || isStaff || isContent) && <MenuLink href={isStaff ? '/admin' : '/admin/content'} icon={isAdmin ? <ShieldCheck /> : <LayoutDashboard />} onClick={() => setMenu(false)}>لوحة الإدارة</MenuLink>}
                    <button onClick={signOut} className="flex w-full items-center gap-2.5 rounded-2xl px-3 py-2.5 text-sm text-red-600 hover:bg-red-50">
                      <LogOut className="h-4 w-4" /> تسجيل الخروج
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <Link href="/auth/login" className="flex h-11 items-center rounded-2xl bg-ink px-4 text-sm font-medium text-white transition hover:bg-brand-800 md:h-12 md:px-5">
              تسجيل الدخول
            </Link>
          )}
        </nav>
      </div>
      {showSearch && (
        <div className="container space-y-2 pb-3 md:hidden">
          <SearchBar />
        </div>
      )}
    </header>
  );
}

function MenuLink({ href, icon, children, onClick }: { href: string; icon: React.ReactNode; children: React.ReactNode; onClick: () => void }) {
  return (
    <Link href={href} onClick={onClick} className="flex items-center gap-2.5 rounded-2xl px-3 py-2.5 text-sm text-ink-soft hover:bg-mist hover:text-ink [&>svg]:h-4 [&>svg]:w-4">
      {icon}{children}
    </Link>
  );
}
