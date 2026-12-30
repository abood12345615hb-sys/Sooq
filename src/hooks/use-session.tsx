'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { getSupabase } from '@/lib/supabase/client';
import type { MyContext } from '@/lib/types';
import { useCartStore } from '@/stores/cart-store';
import { mergeCart, toBrief, type CartBrief } from '@/lib/api/cart';
import { clearCache } from '@/lib/client-cache';
import { isSellerAccount } from '@/lib/account-type';

type SessionValue = {
  user: User | null; ctx: MyContext; loading: boolean;
  refresh: () => Promise<void>;
  isAdmin: boolean; isStaff: boolean; isMerchant: boolean; isCourier: boolean; isHub: boolean; isFinance: boolean; isContent: boolean; isSeller: boolean;
};
const SessionContext = createContext<SessionValue | null>(null);

/** العودة للتبويب خلال هذه المدة لا تعيد تحميل الحساب (الإشعارات تصل لحظيًا) */
const FRESH_MS = 5 * 60_000;

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const sb = getSupabase();
  const [user, setUser] = useState<User | null>(null);
  const [ctx, setCtx] = useState<MyContext>(null);
  const [loading, setLoading] = useState(true);
  const setCart = useCartStore((s) => s.setCart);
  // آخر تحميل: لمن ومتى (Supabase يعيد إرسال SIGNED_IN مع كل عودة للتبويب)
  const last = useRef<{ uid: string | null; at: number }>({ uid: null, at: 0 });

  // يمنع تشغيل أكثر من تحديث في نفس الوقت (كان يسبب تعليقًا عند الدخول)
  const inflight = useRef<Promise<void> | null>(null);

  const load = useCallback(async (u: User | null) => {
    // بيانات حساب لا تبقى لحساب آخر (والزائر لا يملك إلا حالات المشاهدة)
    if (last.current.uid !== (u?.id ?? null)) clearCache(last.current.uid ? undefined : 'stories');
    last.current = { uid: u?.id ?? null, at: Date.now() };
    // الكائن نفسه يبقى ما لم يتغيّر الحساب حتى لا تُعاد طلبات الصفحات المعتمدة عليه
    setUser((prev) => (prev && u && prev.id === u.id && prev.updated_at === u.updated_at ? prev : u));
    try {
      if (u) {
        // دمج سلة الزائر بعد الدخول
        const guest = useCartStore.getState().guest;
        if (guest.length) {
          try {
            await mergeCart(sb, guest.map((g) => ({ offer_id: g.offer_id, qty: g.qty })));
            useCartStore.getState().clearGuest();
          } catch { /* تُترك محليًا وتُعاد المحاولة لاحقًا */ }
        }
        // طلب واحد يحمل الحساب والصلاحيات والإشعارات والسلة
        const { data: c, error: cErr } = await sb.rpc('get_my_context');
        if (c && !cErr) {
          const { cart, ...rest } = c as NonNullable<MyContext> & { cart?: CartBrief };
          setCtx(rest as MyContext);
          if (cart) setCart(toBrief(cart));
          // نسخة محلية لسياق المستخدم تتيح لقسم «محلي» العمل دون إنترنت (للعرض فقط؛ الصلاحيات تُفرض في الخادم)
          try { localStorage.setItem(`sawqy-ctx-${u.id}`, JSON.stringify(rest)); } catch { /* تخزين غير متاح */ }
        } else {
          let cached: MyContext = null;
          try { const raw = localStorage.getItem(`sawqy-ctx-${u.id}`); cached = raw ? (JSON.parse(raw) as MyContext) : null; } catch { /* */ }
          setCtx(cached);
          last.current.at = 0; // تعذّر الجلب: نعيد المحاولة عند أول عودة للتبويب
        }
      } else {
        setCtx(null);
        try { Object.keys(localStorage).filter((k) => k.startsWith('sawqy-ctx-')).forEach((k) => localStorage.removeItem(k)); } catch { /* */ }
        setCart({ count: useCartStore.getState().guest.reduce((s, g) => s + g.qty, 0), total: null });
      }
    } catch {
      /* خطأ شبكة مؤقت: لا نترك الواجهة عالقة */
    } finally {
      setLoading(false);
    }
  }, [sb, setCart]);

  const refresh = useCallback(async () => {
    if (inflight.current) return inflight.current;
    inflight.current = (async () => {
      // getSession يقرأ الجلسة محليًا بلا رحلة شبكة؛ التحقق الفعلي يتم في قاعدة البيانات (RLS)
      const { data: { session } } = await sb.auth.getSession();
      await load(session?.user ?? null);
    })().finally(() => { inflight.current = null; });
    return inflight.current;
  }, [sb, load]);

  useEffect(() => {
    // INITIAL_SESSION يصل فور التحميل فيغني عن استدعاء منفصل.
    // لا نستدعي Supabase داخل callback مباشرة (يسبب قفلًا وتعليقًا) — نؤجله بـ setTimeout.
    const { data: sub } = sb.auth.onAuthStateChange((event, session) => {
      if (event === 'TOKEN_REFRESHED') return; // الحساب نفسه؛ الرمز الجديد يستخدمه العميل تلقائيًا
      const uid = session?.user?.id ?? null;
      if (event === 'SIGNED_IN' && uid && uid === last.current.uid && Date.now() - last.current.at < FRESH_MS) return;
      if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED' || event === 'MFA_CHALLENGE_VERIFIED') {
        setTimeout(() => { load(session?.user ?? null); }, 0);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [sb, load]);

  // إشعارات لحظية (Realtime يحترم RLS)
  const uid = user?.id;
  useEffect(() => {
    if (!uid) return;
    const ch = sb.channel(`notif-${uid}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` },
        (payload) => {
          setCtx((c) => (c ? { ...c, unread: c.unread + 1 } : c));
          import('sonner').then(({ toast }) => toast((payload.new as { title: string }).title));
        })
      .subscribe();
    return () => { sb.removeChannel(ch); };
  }, [sb, uid]);

  const value = useMemo<SessionValue>(() => {
    const roles = ctx?.roles ?? [];
    return {
      user, ctx, loading, refresh,
      isAdmin: roles.includes('super_admin') || roles.includes('admin'),
      isStaff: roles.some((r) => ['super_admin', 'admin', 'operations', 'finance', 'support'].includes(r)),
      isCourier: roles.includes('courier'),
      isHub: roles.some((r) => ['hub', 'operations', 'admin', 'super_admin'].includes(r)),
      isFinance: roles.some((r) => ['finance', 'admin', 'super_admin'].includes(r)),
      isContent: roles.some((r) => ['content', 'admin', 'super_admin'].includes(r)),
      isMerchant: (ctx?.stores?.length ?? 0) > 0,
      isSeller: isSellerAccount(user),
    };
  }, [user, ctx, loading, refresh]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const v = useContext(SessionContext);
  if (!v) throw new Error('useSession must be used within SessionProvider');
  return v;
}
