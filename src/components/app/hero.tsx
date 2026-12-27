import { Art } from '@/components/ui/art';
import { cn } from '@/lib/utils';
import { Phone } from './phone';

/** خلفية داكنة ثابتة في كل الأوضاع، ألوانها من هوية سوقي */
export const NIGHT = { background: 'radial-gradient(70% 55% at 85% 8%, rgba(255,121,22,.38) 0%, transparent 60%), radial-gradient(80% 60% at 5% 60%, rgba(7,158,165,.65) 0%, transparent 65%), linear-gradient(165deg, #06383B 0%, #041D1F 70%)' };

export function PhoneStage({ className }: { className?: string }) {
  return (
    <div className={cn('relative mx-auto aspect-[10/9] w-full max-w-[420px]', className)} aria-hidden>
      <span className="absolute left-1/2 top-1/2 h-[78%] w-[78%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-500/40 blur-3xl" />
      <Phone shot="dark" className="absolute bottom-0 right-[7%] w-[37%] rotate-[9deg]" />
      <Phone shot="stores" className="absolute bottom-0 left-[7%] w-[37%] -rotate-[9deg]" />
      <Phone shot="home" priority className="absolute bottom-0 left-1/2 w-[43%] -translate-x-1/2" />
      <span className="absolute left-0 top-[6%] w-[19%] animate-float"><Art name="shopping-bags" size={96} className="h-auto w-full drop-shadow-2xl" /></span>
      <span className="absolute right-0 top-[2%] w-[17%] animate-float [animation-delay:1.2s]"><Art name="bell" size={96} className="h-auto w-full drop-shadow-2xl" /></span>
      <span className="absolute bottom-[4%] right-[-1%] w-[18%] animate-float [animation-delay:2.1s]"><Art name="delivery-truck" size={96} className="h-auto w-full drop-shadow-2xl" /></span>
    </div>
  );
}
