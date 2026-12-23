'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef } from 'react';

type Props = Omit<React.ComponentProps<typeof Link>, 'href' | 'prefetch'> & { href: string };

/**
 * رابط يُحمّل الصفحة مسبقًا عند ملامسته أو المرور فوقه فقط،
 * بدل تحميل كل الروابط الظاهرة على الشاشة (عشرات الطلبات في الصفحات الطويلة).
 */
export function FastLink({ href, onTouchStart, onTouchMove, onMouseEnter, ...rest }: Props) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const warm = () => router.prefetch(href);
  return (
    <Link
      href={href} prefetch={false}
      // مهلة قصيرة حتى لا يُحمّل شيء أثناء التمرير بالإصبع
      onTouchStart={(e) => { clearTimeout(timer.current); timer.current = setTimeout(warm, 50); onTouchStart?.(e); }}
      onTouchMove={(e) => { clearTimeout(timer.current); onTouchMove?.(e); }}
      onMouseEnter={(e) => { warm(); onMouseEnter?.(e); }}
      {...rest}
    />
  );
}
