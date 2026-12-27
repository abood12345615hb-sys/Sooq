type Native = { theme(v: string): void; print(): void; saveFile(name: string, type: string, base64: string): void };
declare global { interface Window { SuoqiApp?: Native } }

/**
 * داخل تطبيق أندرويد لا يستطيع المتصفح المدمج الطباعة ولا حفظ ملف أنشأته الصفحة (CSV، نسخة احتياطية، صورة QR)،
 * فنمررها للتطبيق. لا يفعل شيئًا في المتصفحات العادية.
 */
export function connectNativeApp() {
  const app = window.SuoqiApp;
  if (!app?.saveFile || (window as { __nativeReady?: boolean }).__nativeReady) return;
  (window as { __nativeReady?: boolean }).__nativeReady = true;
  window.print = () => app.print();
  const blobs = new Map<string, Blob>();
  const create = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (o: Blob | MediaSource) => { const u = create(o); if (o instanceof Blob) { blobs.set(u, o); if (blobs.size > 20) blobs.delete(blobs.keys().next().value!); } return u; };
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    const blob = blobs.get(this.href);
    if (!this.hasAttribute('download') || !(blob || this.href.startsWith('data:'))) return click.call(this);
    const name = this.download || 'suoqi';
    if (blob) {
      const r = new FileReader();
      r.onload = () => app.saveFile(name, blob.type.split(';')[0], String(r.result).split(',')[1] ?? '');
      r.readAsDataURL(blob);
    } else {
      const m = /^data:([^;,]*)[^,]*;base64,(.*)$/.exec(this.href);
      if (m) app.saveFile(name, m[1], m[2]);
    }
  };
}
