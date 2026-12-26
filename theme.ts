import colors from 'tailwindcss/colors';

/**
 * ألوان الواجهة كمتغيرات: كل لون له قيمة فاتحة وقيمة داكنة، بحسب دوره (خلفية / نص / حد).
 * الشاشات تستخدم الأسماء نفسها (bg-white, text-ink…) فيعمل الوضع الداكن في كل الصفحات دون تكرار الأصناف.
 * للأبيض الثابت فوق خلفية ملوّنة يُستخدم snow (لا يتغيّر مع الوضع).
 */
const brand = { 50: '#EAF8F8', 100: '#CDEFF0', 200: '#9EDFE1', 300: '#64CACE', 400: '#2DB3B9', 500: '#079EA5', 600: '#067F86', 700: '#08666C', 800: '#0B5257', 900: '#0D2B2C' };
const accent = { 50: '#FFF3EA', 100: '#FFE3CF', 300: '#FFBE8A', 400: '#FF9A4D', 500: '#FF7916', 600: '#E8650A', 800: '#9A3F00' };
const FAMILIES = ['red', 'emerald', 'orange', 'amber', 'sky', 'violet'] as const;
type Family = (typeof FAMILIES)[number];
const tw = (f: Family, s: number) => (colors[f] as Record<number, string>)[s]!;

export type Dark = {
  page: string; card: string; raised: string; hover: string; line: string; line2: string;
  text: string; soft: string; muted: string; chip: string; deep: string;
  tint: string; tint2: string; tintLine: string; link: string; link2: string; accentTint: string;
  /** نسبة لون الحالة (أحمر/أخضر…) فوق البطاقة */
  state: number;
};

/** النموذج 1: ليل فيروزي — درجات من لون الشعار */
export const TEAL_NIGHT: Dark = {
  page: '#081718', card: '#102526', raised: '#183334', hover: '#214143', line: '#1F3D3E', line2: '#2C5153',
  text: '#E9F4F4', soft: '#A9C3C3', muted: '#83A1A2', chip: '#0A8F96', deep: '#17393B',
  tint: '#12383A', tint2: '#17484B', tintLine: '#226064', link: '#5FD0D5', link2: '#8FE0E3', accentTint: '#3A2413', state: 0.17,
};
/** النموذج 2: أسود هادئ — رمادي محايد وأسود كامل للخلفية */
export const BLACK: Dark = {
  page: '#000000', card: '#151517', raised: '#212124', hover: '#2C2C30', line: '#28282C', line2: '#3A3A40',
  text: '#F4F4F5', soft: '#B4B4BB', muted: '#92929B', chip: '#3E3E45', deep: '#1B1B1E',
  tint: '#0E2A2B', tint2: '#123A3C', tintLine: '#1C5558', link: '#4CC9CF', link2: '#86DEE1', accentTint: '#331D0C', state: 0.16,
};

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => '#' + rgb(a).map((v, i) => Math.round(v * t + rgb(b)[i]! * (1 - t)).toString(16).padStart(2, '0')).join('');

/** [متغير، فاتح، داكن] */
function table(d: Dark): [string, string, string][] {
  const s = colors.slate as Record<number, string>;
  const rows: [string, string, string][] = [
    ['b-white', '#FFFFFF', d.card], ['b-surface', '#F6FAFA', d.page], ['b-mist', '#F1F7F7', d.raised], ['b-line', '#E4EDED', d.line2], ['b-ink', '#0D2B2C', d.chip],
    ['b-slate-50', s[50]!, d.raised], ['b-slate-100', s[100]!, d.raised], ['b-slate-200', s[200]!, d.hover],
    ['b-brand-50', brand[50], d.tint], ['b-brand-100', brand[100], d.tint2], ['b-brand-900', brand[900], d.deep], ['b-accent-50', accent[50], d.accentTint],
    ['t-ink', '#0D2B2C', d.text], ['t-soft', '#577172', d.soft], ['t-muted', '#98AEAF', d.muted],
    ['t-brand-500', brand[500], d.link], ['t-brand-600', brand[600], d.link], ['t-brand-700', brand[700], d.link], ['t-brand-800', brand[800], d.link2], ['t-brand-900', brand[900], d.link2],
    ['t-accent-500', accent[500], accent[400]], ['t-accent-600', accent[600], accent[400]], ['t-accent-800', accent[800], accent[300]],
    ['t-slate-600', s[600]!, d.soft], ['t-slate-700', s[700]!, d.text], ['t-slate-300', s[300]!, d.line2], ['t-slate-200', s[200]!, d.line2],
    ['l-white', '#FFFFFF', d.card], ['l-line', '#E4EDED', d.line], ['l-ink', '#0D2B2C', d.chip], ['l-mist', '#F1F7F7', d.raised],
    ['l-slate-100', s[100]!, d.line], ['l-slate-200', s[200]!, d.line2], ['l-slate-300', s[300]!, d.line2], ['l-slate-900', s[900]!, '#FFFFFF'],
    ['l-brand-200', brand[200], d.tintLine], ['l-brand-300', brand[300], brand[500]], ['l-accent-100', accent[100], '#5A3818'], ['l-accent-300', accent[300], '#8A5324'],
  ];
  for (const f of FAMILIES) {
    rows.push([`b-${f}-50`, tw(f, 50), mix(tw(f, 500), d.card, d.state)], [`b-${f}-100`, tw(f, 100), mix(tw(f, 500), d.card, d.state + 0.1)]);
    for (const n of [600, 700, 800, 900]) rows.push([`t-${f}-${n}`, tw(f, n), tw(f, n < 800 ? 400 : 300)]);
    for (const n of [100, 200, 300]) rows.push([`l-${f}-${n}`, tw(f, n), mix(tw(f, 500), d.card, 0.42)]);
  }
  return rows;
}

const vars = (d: Dark, which: 1 | 2) => Object.fromEntries(table(d).map((r) => [`--${r[0]}`, rgb(r[which]).join(' ')]));
export const lightVars = vars(TEAL_NIGHT, 1);
export const darkVars = (d: Dark) => vars(d, 2);

/** يحوّل المتغيرات ذات البادئة المطلوبة إلى شجرة ألوان Tailwind */
function group(prefix: string) {
  const out: Record<string, string | Record<string, string>> = {};
  for (const [name] of table(TEAL_NIGHT)) {
    if (!name.startsWith(`${prefix}-`)) continue;
    const [family, shade] = name.slice(prefix.length + 1).split('-');
    const v = `rgb(var(--${name}) / <alpha-value>)`;
    if (!shade) out[family!] = v; else (out[family!] ??= {} as Record<string, string>, (out[family!] as Record<string, string>)[shade] = v);
  }
  return out;
}
const t = group('t') as Record<string, string | Record<string, string>>;
const { soft, muted, ink: tInk, ...textRest } = t;
export const themeColors = { brand, accent, ink: { DEFAULT: '#0D2B2C', soft: '#577172', muted: '#98AEAF' }, mist: '#F1F7F7', line: '#E4EDED', surface: '#F6FAFA', snow: '#FFFFFF' };
export const backgrounds = group('b');
export const texts = { ...textRest, ink: { DEFAULT: tInk, soft, muted } };
export const lines = group('l');
