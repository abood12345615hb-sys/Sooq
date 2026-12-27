import { cn } from '@/lib/utils';

/** إطار هاتف يعرض لقطة حقيقية من سوقي */
export function Phone({ shot, className, priority }: { shot: 'home' | 'dark' | 'stores'; className?: string; priority?: boolean }) {
  return (
    <div className={cn('aspect-[39/80] rounded-[13%/6.4%] bg-[#0b1213] p-[2.6%] shadow-[0_40px_80px_-24px_rgba(0,0,0,.65)] ring-1 ring-white/20', className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/app/${shot}.webp`} alt="" width={520} height={1067} decoding="async" loading={priority ? 'eager' : 'lazy'} className="h-full w-full rounded-[11%/5.4%] object-cover object-top" />
      <span className="absolute left-1/2 top-[1.6%] h-[1.7%] w-[26%] -translate-x-1/2 rounded-full bg-[#0b1213]" />
    </div>
  );
}
