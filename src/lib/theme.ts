/** الأساسي فاتح لكل الزوار. الداكن اختيار من العميل ويُحفظ على جهازه */
export type ThemeChoice = 'light' | 'teal' | 'black';
export const THEME_KEY = 'sawqy-theme';
export const THEMES: { v: ThemeChoice; l: string; page: string; card: string; accent: string }[] = [
  { v: 'light', l: 'فاتح', page: '#F6FAFA', card: '#FFFFFF', accent: '#079EA5' },
  { v: 'teal', l: 'ليل فيروزي', page: '#081718', card: '#183334', accent: '#5FD0D5' },
  { v: 'black', l: 'أسود هادئ', page: '#000000', card: '#212124', accent: '#4CC9CF' },
];

/** يُنفَّذ قبل رسم الصفحة حتى لا تومض بيضاء */
export const THEME_SCRIPT = `(function(){var a=window.__theme=function(v){var d=v==='teal'||v==='black',c=document.documentElement.classList;c.toggle('dark',d);c.toggle('black',v==='black');var t=document.querySelector('meta[name=theme-color]');if(t)t.content=v==='black'?'#151517':d?'#102526':'#079EA5'};try{a(localStorage.getItem('${THEME_KEY}'))}catch(e){}addEventListener('storage',function(e){if(e.key==='${THEME_KEY}')a(e.newValue)})})()`;

export function readTheme(): ThemeChoice {
  if (typeof document === 'undefined') return 'light';
  const c = document.documentElement.classList;
  return c.contains('black') ? 'black' : c.contains('dark') ? 'teal' : 'light';
}
export function applyTheme(v: ThemeChoice) {
  try { if (v === 'light') localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, v); } catch { /* التخزين غير متاح: يسري حتى إغلاق الصفحة */ }
  (window as unknown as { __theme?: (v: ThemeChoice) => void }).__theme?.(v);
  window.dispatchEvent(new Event('sawqy-theme'));
}
