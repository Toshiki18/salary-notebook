// 給与ノートのサービスワーカー
// 方針：常に最新版を取りに行き（ネットワーク優先）、つながらないときだけ保存しておいた画面を出す。
// 給与データ（Supabase）は保存しない。
const CACHE = 'salary-notebook-shell-v1';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'config.js', 'lib/supabase-2.119.2.js',
  'manifest.webmanifest', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return; // Supabase やフォントには触らない
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(req, { cache: 'no-cache' });
      if (res.ok) cache.put(url.pathname + (url.pathname.endsWith('/') ? '' : ''), res.clone());
      return res;
    } catch (err) {
      const hit = await cache.match(url.pathname, { ignoreSearch: true })
        || (req.mode === 'navigate' && await cache.match('./'));
      if (hit) return hit;
      throw err;
    }
  })());
});
