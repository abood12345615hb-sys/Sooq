/** @type {import('next').NextConfig} */
const supabaseHost = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://example.supabase.co').host;

// سياسة أمان المحتوى: لا سكربتات خارجية، اتصال فقط بـ Supabase وخدمات تسجيل أجهزة Firebase
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'" + (process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''),
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https://${supabaseHost} https://images.unsplash.com`,
  `media-src 'self' blob: https://${supabaseHost}`,
  "font-src 'self' data:",
  `connect-src 'self' https://${supabaseHost} wss://${supabaseHost} https://firebaseinstallations.googleapis.com https://fcmregistrations.googleapis.com https://firebase.googleapis.com`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
];

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // البحث بالصورة: مكتبات الخادم تبقى خارج التجميع، ويُرفق النموذج والمحرك (Linux x64 + بديل WASM) مع مساري البحث فقط
  serverExternalPackages: ['onnxruntime-node', 'onnxruntime-web', 'sharp'],
  outputFileTracingIncludes: Object.fromEntries(['/api/image-search', '/api/image-search/embed'].map((r) => [r, [
    './models/**',
    './node_modules/onnxruntime-node/bin/napi-v6/linux/x64/**',
    './node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.{mjs,wasm}',
  ]])),
  outputFileTracingExcludes: Object.fromEntries(['/api/image-search', '/api/image-search/embed'].map((r) => [r, [
    './node_modules/onnxruntime-node/bin/napi-v6/{win32,darwin}/**',
    './node_modules/onnxruntime-node/bin/napi-v6/linux/arm64/**',
    './node_modules/onnxruntime-web/dist/*.{jsep,jspi,asyncify}.*',
  ]])),
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: supabaseHost, pathname: '/storage/v1/object/public/**' },
      { protocol: 'https', hostname: 'images.unsplash.com' },
    ],
  },
  // ملف ربط تطبيق أندرويد يُخدَم من مسار عادي (لا يحتاج مجلدًا مخفيًا في public)
  async rewrites() {
    return { beforeFiles: [{ source: '/.well-known/assetlinks.json', destination: '/api/assetlinks' }] };
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
