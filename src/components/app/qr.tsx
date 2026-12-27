'use client';
import { useMemo } from 'react';
import { encode } from 'uqr';

/** رمز QR متجه يُولَّد في المتصفح. الخلفية بيضاء دائمًا حتى يُقرأ في الوضع الداكن */
export function QrCode({ value, className, id }: { value: string; className?: string; id?: string }) {
  const { path, n } = useMemo(() => {
    const q = encode(value, { ecc: 'Q', border: 0 });
    let d = '';
    q.data.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x} ${y}h1v1h-1z`; }));
    return { path: d, n: q.size };
  }, [value]);
  const c = n / 2;
  return (
    <svg id={id} viewBox={`-2 -2 ${n + 4} ${n + 4}`} className={className} role="img" aria-label="رمز QR لتنزيل تطبيق سوقي" shapeRendering="crispEdges" xmlns="http://www.w3.org/2000/svg">
      <rect x="-2" y="-2" width={n + 4} height={n + 4} rx="2" fill="#fff" />
      <path d={path} fill="#0D2B2C" />
      <g shapeRendering="geometricPrecision" transform={`translate(${c - 3.4} ${c - 3.4})`}>
        <rect width="6.8" height="6.8" rx="1.6" fill="#fff" />
        <rect x=".7" y=".7" width="5.4" height="5.4" rx="1.3" fill="#079EA5" />
        <path d="M2.5 2.9v-.3a.9.9 0 0 1 1.8 0v.3" fill="none" stroke="#fff" strokeWidth=".42" />
        <path d="M1.95 2.9h2.9l.22 1.95H1.73z" fill="#fff" />
      </g>
    </svg>
  );
}
