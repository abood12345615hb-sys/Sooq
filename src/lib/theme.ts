/** الأساسي فاتح لكل الزوار. الداكن اختيار من العميل ويُحفظ على جهازه */
export type ThemeChoice = 'light' | 'teal' | 'black';
export const THEME_KEY = 'sawqy-theme';
export const THEMES: { v: ThemeChoice; l: string; page: string; card: string; accent: string }[] = [
  { v: 'light', l: 'فاتح', page: '#F6FAFA', card: '#FFFFFF', accent: '#079EA5' },
  { v: 'teal', l: 'ليل فيروزي', page: '#081718', card: '#183334', accent: '#5FD0D5' },
  { v: 'black', l: 'أسود هادئ', page: '#000000', card: '#212124', accent: '#4CC9CF' },
];

/**
 * يُنفَّذ قبل رسم الصفحة حتى لا تومض بيضاء.
 * ويراقب كلاس الصفحة: إن اختلف نص الصفحة قبل اكتمال التشغيل (ترجمة المتصفح أو إضافة) يعيد React بناءها ويمسح الكلاس،
 * فنعيد الوضع المختار فورًا قبل أن يُرسم أي شيء.
 */
export const THEME_SCRIPT = `(function(){var h=document.documentElement,cur=null;function on(v){var c=h.classList,d=v==='teal'||v==='black';if(c.contains('dark')!==d)c.toggle('dark',d);if(c.contains('black')!==(v==='black'))c.toggle('black',v==='black');return d}var a=window.__theme=function(v){cur=v;var d=on(v);var t=document.querySelector('meta[name=theme-color]');if(t)t.content=v==='black'?'#151517':d?'#102526':'#079EA5';try{window.SuoqiApp&&window.SuoqiApp.theme(v||'light')}catch(e){}};try{a(localStorage.getItem('${THEME_KEY}'))}catch(e){}new MutationObserver(function(){on(cur)}).observe(h,{attributes:true,attributeFilter:['class']});addEventListener('storage',function(e){if(e.key==='${THEME_KEY}')a(e.newValue)})})()`;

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
