'use client';
import { useEffect, useState } from 'react';
import { getSupabase } from '@/lib/supabase/client';
import { cached } from '@/lib/client-cache';
import { PromoCarousel, type BannerLook, type Slide } from './promo-carousel';

/** حملات الإدارة ومعها بنرات المتاجر الممولة بوسم «ممول». لا تُحجز مساحة عند عدم وجود أي منها */
export function HomeCampaigns({ slides, look }: { slides: Slide[]; look: BannerLook }) {
  const [ads, setAds] = useState<Slide[]>([]);
  useEffect(() => {
    let alive = true;
    const sb = getSupabase();
    cached<Slide[]>('banners', 5 * 60_000, async () => {
      const { data, error } = await sb.rpc('get_sponsored_banners');
      if (error) throw error;
      const l = ((data ?? []) as Slide[]).map((x) => ({ ...x, sponsored: true }));
      l.forEach((x) => sb.rpc('ad_track', { p_campaign: x.campaign_id, p_event: 'view' }).then(() => {}));
      return l;
    }).then((l) => { if (alive) setAds(l); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const all = [...slides, ...ads];
  return all.length ? <PromoCarousel slides={all} look={look} compact /> : null;
}
