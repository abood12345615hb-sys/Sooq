export type ThemeChoice = 'auto' | 'light' | 'dark';
export const THEME_KEY = 'sawqy-theme';

/** يُنفَّذ قبل رسم الصفحة حتى لا تومض بيضاء. «تلقائي» يتبع إعداد الجهاز */
export const THEME_SCRIPT = `(function(){try{var c=localStorage.getItem('${THEME_KEY}')||'auto',m=matchMedia('(prefers-color-scheme: dark)');function a(){var d=c==='dark'||(c==='auto'&&m.matches);document.documentElement.classList.toggle('dark',d);var t=document.querySelector('meta[name=theme-color]');if(t)t.content=d?'#102526':'#079EA5'}a();window.__theme=function(v){c=v;a()};m.addEventListener('change',a)}catch(e){}})()`;

export function readTheme(): ThemeChoice {
  try { const v = localStorage.getItem(THEME_KEY); return v === 'dark' || v === 'light' ? v : 'auto'; } catch { return 'auto'; }
}
export function applyTheme(v: ThemeChoice) {
  try { if (v === 'auto') localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, v); } catch { /* التخزين غير متاح: يسري حتى إغلاق الصفحة */ }
  (window as unknown as { __theme?: (v: ThemeChoice) => void }).__theme?.(v);
}
