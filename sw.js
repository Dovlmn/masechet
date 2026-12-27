const CACHE = 'masechet-v22';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'clean.js', 'editor.js', 'topics.js', 'segs.js', 'terms-seed.js', 'manifest.webmanifest', 'vendor/jszip.min.js',
  'vendor/mammoth.browser.min.js', 'vendor/docx.iife.js',
  'fonts/frank-400.woff2', 'fonts/frank-500.woff2', 'fonts/frank-700.woff2', 'fonts/heebo-400.woff2', 'fonts/heebo-500.woff2',
  'fonts/david-libre-hebrew-400-normal.woff2', 'fonts/david-libre-hebrew-700-normal.woff2', 'fonts/noto-serif-hebrew-hebrew-400-normal.woff2', 'fonts/noto-serif-hebrew-hebrew-700-normal.woff2', 'fonts/bona-nova-hebrew-400-normal.woff2', 'fonts/bona-nova-hebrew-700-normal.woff2', 'fonts/assistant-hebrew-400-normal.woff2', 'fonts/assistant-hebrew-700-normal.woff2', 'fonts/rubik-hebrew-400-normal.woff2', 'fonts/rubik-hebrew-700-normal.woff2', 'fonts/miriam-libre-hebrew-400-normal.woff2', 'fonts/miriam-libre-hebrew-700-normal.woff2', 'fonts/alef-hebrew-400-normal.woff2', 'fonts/alef-hebrew-700-normal.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png', 'icons/emblem.png', 'icons/favicon.png',
  'ipad/', 'ipad/index.html', 'ipad/ipad.js', 'ipad/ipad.css', 'ipad/_shared.js', 'ipad/manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('masechet-') && k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
// קוד האפליקציה: תמיד מהשרת (עוקף את מטמון ה-CDN), ובלי רשת – מהמטמון. ספריות וגופנים: מהמטמון.
const LIVE = /\/(index\.html|app\.js|clean\.js|editor\.js|topics\.js|segs\.js|terms-seed\.js|style\.css|manifest\.webmanifest|ipad\.js|ipad\.css|_shared\.js)?$/;
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (LIVE.test(u.pathname)) {
    const bust = u.origin + u.pathname + '?_=' + Date.now();
    e.respondWith(fetch(bust, { cache: 'no-store' }).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(u.origin + u.pathname, c)); } return r; })
      .catch(() => caches.open(CACHE).then(ca => ca.match(u.origin + u.pathname).then(r => r || ca.match(new URL('index.html', location.href).href)))));
  } else {
    e.respondWith(caches.open(CACHE).then(ca => ca.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request).then(res => { const c = res.clone(); caches.open(CACHE).then(ca => ca.put(e.request, c)); return res; })));
  }
});
