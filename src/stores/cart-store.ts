'use client';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export type GuestItem = { offer_id: string; qty: number; name: string; image: string | null; price: number; slug: string };

type CartState = {
  count: number;              // عدد القطع (للحساب المسجل يأتي من الخادم)
  total: number | null;       // مجموع المنتجات قبل التوصيل للحساب المسجل (null = غير معروف بعد)
  guest: GuestItem[];         // سلة الزائر محليًا حتى تسجيل الدخول
  pulse: number;              // لتحريك أيقونة السلة
  setCart: (c: { count: number; total: number | null }) => void;
  bump: () => void;
  addGuest: (item: GuestItem) => void;
  setGuestQty: (offerId: string, qty: number) => void;
  clearGuest: () => void;
};

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      count: 0, total: null, guest: [], pulse: 0,
      setCart: ({ count, total }) => set({ count, total }),
      bump: () => set({ pulse: get().pulse + 1 }),
      addGuest: (item) => {
        const guest = [...get().guest];
        const i = guest.findIndex((g) => g.offer_id === item.offer_id);
        if (i >= 0) guest[i] = { ...guest[i], qty: Math.min(99, guest[i].qty + item.qty) };
        else if (guest.length < 50) guest.push(item);
        set({ guest, count: guest.reduce((s, g) => s + g.qty, 0) });
      },
      setGuestQty: (offerId, qty) => {
        const guest = get().guest.map((g) => (g.offer_id === offerId ? { ...g, qty } : g)).filter((g) => g.qty > 0);
        set({ guest, count: guest.reduce((s, g) => s + g.qty, 0) });
      },
      clearGuest: () => set({ guest: [] }),
    }),
    {
      name: 'sawqy-cart',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ guest: s.guest }),
    },
  ),
);
