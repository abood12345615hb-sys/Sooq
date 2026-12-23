import { art } from '@/lib/category-art';

/** رسمة ثلاثية الأبعاد جاهزة بصيغة WebP (بلا معالجة في الخادم). size: مقاس العرض بالبكسل */
export function Art({ name, size, className, priority }: { name: string; size: number; className?: string; priority?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={art(name, size <= 56)} alt="" width={size} height={size} decoding="async"
      loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : undefined} className={className} />
  );
}
