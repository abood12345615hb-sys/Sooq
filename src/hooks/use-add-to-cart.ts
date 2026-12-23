'use client';
import { useState } from 'react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { addToCart } from '@/lib/api/cart';
import { useCartStore, type GuestItem } from '@/stores/cart-store';
import { useSession } from '@/hooks/use-session';
import { errorMessage } from '@/lib/utils';

export function useAddToCart() {
  const { user } = useSession();
  const [busy, setBusy] = useState(false);
  const addGuest = useCartStore((s) => s.addGuest);
  const setCart = useCartStore((s) => s.setCart);
  const bump = useCartStore((s) => s.bump);

  async function add(item: GuestItem) {
    setBusy(true);
    try {
      if (user) {
        setCart(await addToCart(getSupabase(), item.offer_id, item.qty));
      } else {
        addGuest(item);
      }
      bump();
      toast.success('أُضيف إلى السلة', { description: item.name });
      return true;
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { add, busy };
}
