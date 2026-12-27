'use client';
import { useMoney } from '@/hooks/use-settings';
import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { FastLink as Link } from '@/components/ui/fast-link';
import { Art } from '@/components/ui/art';
import { getSupabase } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';

export type Slide = { id: string; title: string; subtitle: string | null; link: string | null; theme: string; ends_at: string | null; image_url?: string | null; sponsored?: boolean; campaign_id?: string; price?: number | null };
export type BannerLook = 'split' | 'photo';

/** ألوان كل حملة ورسوماتها حسب «اللون» المختار من لوحة المحتوى؛ وتحل صورة المنتج محل الرسومات عند إضافتها */
const THEMES: Record<string, { from: string; to: string; btn: string; imgs: [string, string] }> = {
  orange: { from: '#F26A0A', to: '#FFA14D', btn: '#B34700', imgs: ['shopping-bags', 'label'] },
  teal: { from: '#067C82', to: '#12B3BA', btn: '#075E63', imgs: ['package', 'delivery-truck'] },
  ink: { from: '#0D2B2C', to: '#1F5F61', btn: '#0D2B2C', imgs: ['honey-pot', 'hot-beverage'] },
  violet: { from: '#5B21B6', to: '#9361F0', btn: '#5B21B6', imgs: ['wrapped-gift', 'sparkles'] },
};
const EVERY = 7000;

/**
 * بنر بارتفاع متوازن: يُسحب بالإصبع يمينًا ويسارًا، ويتقدم وحده ببطء.
 * يتوقف التقدم عند اللمس أو التحويم أو التركيز، ولا يعمل لمن أوقف الحركة في جهازه.
 */
export function PromoCarousel({ slides, look = 'split', compact }: { slides: Slide[]; look?: BannerLook; compact?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const [hold, setHold] = useState(false);
  const resume = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const n = slides.length;

  const go = useCallback((k: number) => {
    const el = box.current;
    const to = el?.children[k] as HTMLElement | undefined;
    if (el && to) el.scrollTo({ left: to.offsetLeft - (el.clientWidth - to.clientWidth) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, []);
  const touch = useCallback(() => { setHold(true); clearTimeout(resume.current); }, []);
  const release = useCallback(() => { clearTimeout(resume.current); resume.current = setTimeout(() => setHold(false), 6000); }, []);
  useEffect(() => () => clearTimeout(resume.current), []);

  useEffect(() => {
    if (n < 2 || hold || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => { if (!document.hidden) go((i + 1) % n); }, EVERY);
    return () => clearInterval(t);
  }, [n, hold, i, go]);

  function onScroll() {
    const el = box.current;
    if (!el) return;
    const mid = el.scrollLeft + el.clientWidth / 2;
    let best = 0, gap = Infinity;
    [...el.children].forEach((c, k) => { const h = c as HTMLElement; const d = Math.abs(h.offsetLeft + h.clientWidth / 2 - mid); if (d < gap) { gap = d; best = k; } });
    if (best !== i) setI(best);
  }
  if (!n) return null;

  return (
    <section className="min-w-0" aria-roledescription="عارض شرائح" aria-label={compact ? 'حملات' : 'عروض'}
      onMouseEnter={touch} onMouseLeave={release} onFocus={touch} onBlur={release} onTouchStart={touch} onTouchEnd={release} onTouchCancel={release}>
      <div ref={box} onScroll={onScroll} className="scrollbar-none relative -mx-4 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-4 md:mx-0 md:gap-3 md:px-0">
        {slides.map((s, k) => (
          <div key={s.id} className={cn('shrink-0 snap-center', n > 1 ? 'w-[calc(100%-14px)] md:w-full' : 'w-full')} aria-roledescription="شريحة" aria-label={`${k + 1} من ${n}`}>
            <Card s={s} look={look} compact={compact} first={k === 0 && !compact} />
          </div>
        ))}
      </div>
      {n > 1 && (
        <div className="mt-1 flex justify-center">
          {slides.map((x, k) => (
            <button key={x.id} onClick={() => { touch(); go(k); release(); }} aria-label={`الشريحة ${k + 1}`} aria-current={k === i} className="grid h-6 min-w-5 place-items-center">
              <span className={cn('h-1.5 rounded-full transition-all', k === i ? 'w-5 bg-brand-500' : 'w-1.5 bg-slate-300')} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function Card({ s, look, compact, first }: { s: Slide; look: BannerLook; compact?: boolean; first: boolean }) {
  const money = useMoney();
  const t = THEMES[s.theme] ?? THEMES.teal;
  const size = compact ? 'h-[120px] md:h-[160px]' : 'h-[160px] sm:h-[210px] md:h-[280px]';
  const pad = compact ? 'p-4 md:px-7 md:py-5' : 'p-4 sm:p-7 md:p-10';
  const button = s.link && (
    <span className={cn('mt-2.5 inline-flex h-9 w-fit items-center rounded-full bg-snow px-4 text-xs font-semibold sm:mt-4 sm:h-10 sm:px-5 sm:text-sm', compact && 'mt-2 h-8')} style={{ color: t.btn }}>{s.price ? `${money(s.price)} · تسوّق` : 'تسوّق الآن'}</span>
  );
  const text = (
    <>
      <h2 className={cn('font-bold leading-snug', compact ? 'line-clamp-1 text-base md:text-xl' : 'line-clamp-2', !compact && 'text-lg sm:text-2xl md:text-4xl md:leading-[1.25]')}>{s.title}</h2>
      {s.subtitle && <p className={cn('mt-1 text-xs text-white/90 sm:text-sm md:mt-2', compact ? 'line-clamp-1' : 'line-clamp-2')}>{s.subtitle}</p>}
      {button}
    </>
  );
  const photo = look === 'photo' && s.image_url;
  const inner = photo ? (
    // نموذج 2: صورة العرض تملأ البطاقة، والنص فوق تدرّج يضمن وضوحه
    <>
      <span className="absolute inset-y-0 left-0 w-[62%]"><Image src={s.image_url!} alt="" fill sizes="(max-width:1024px) 62vw, 540px" priority={first} className="object-cover" /></span>
      <span className="absolute inset-0" style={{ background: `linear-gradient(to left, ${t.from} 0%, ${t.from} 38%, ${t.from}B3 55%, ${t.from}00 88%)` }} />
      <span className={cn('relative flex h-full max-w-[64%] flex-col justify-center [&>*]:shrink-0', pad)}>{text}</span>
    </>
  ) : (
    // نموذج 1: نص على خلفية لون الحملة، والمنتج في إطار مستقل
    <>
      <span className="absolute -left-10 -top-16 h-56 w-56 rounded-full bg-snow/10 md:h-96 md:w-96" />
      <span className={cn('relative flex h-full items-center gap-3', pad)}>
        <span className="flex min-w-0 flex-1 flex-col justify-center">{text}</span>
        {s.image_url ? (
          <span className={cn('relative aspect-square shrink-0 overflow-hidden rounded-[20px] bg-snow shadow-[0_14px_30px_-10px_rgba(0,0,0,.45)] md:rounded-[26px]', compact ? 'h-full' : 'h-[88%]')}>
            <Image src={s.image_url} alt="" fill sizes="240px" priority={first} className="object-cover" />
          </span>
        ) : (
          <span className="relative aspect-square h-full shrink-0">
            <Art name={t.imgs[0]} size={256} priority={first} className="absolute right-0 top-[4%] w-[80%] drop-shadow-[0_14px_14px_rgba(0,0,0,.25)]" />
            <Art name={t.imgs[1]} size={128} className="absolute bottom-0 left-0 w-[40%] drop-shadow-[0_10px_10px_rgba(0,0,0,.25)]" />
          </span>
        )}
      </span>
    </>
  );
  const cls = cn('relative block w-full overflow-hidden rounded-[22px] text-white md:rounded-[28px]', size);
  const bg = { background: `linear-gradient(105deg, ${t.from}, ${t.to})` };
  const tag = s.sponsored && <span className="absolute left-2.5 top-2.5 rounded-full bg-black/45 px-2 py-0.5 text-[10px] font-medium text-white">ممول</span>;
  const track = () => { if (s.campaign_id) getSupabase().rpc('ad_track', { p_campaign: s.campaign_id, p_event: 'click' }).then(() => {}); };
  return s.link ? <Link href={s.link} onClick={track} className={cls} style={bg} draggable={false}>{inner}{tag}</Link> : <div className={cls} style={bg}>{inner}</div>;
}
