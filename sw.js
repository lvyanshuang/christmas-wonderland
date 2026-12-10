/* 圣诞奇境 · Service Worker
 * 目标：让页面可以「添加到主屏幕 / 安装」并具备基础离线能力。
 * 策略：页面导航走 network-first（保证线上更新即时生效），
 *       其余同源静态资源走 stale-while-revalidate（第二次秒开）。
 * 体积较大的 mediapipe / models（手势识别模型）不进缓存，避免占用几十 MB 空间。
 */
const CACHE = 'xmas-wonderland-v3';
const OFFLINE_ASSETS = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(OFFLINE_ASSETS).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/mediapipe/') || url.pathname.includes('/models/')) return;

  // 页面导航：永远走网络并绕过 HTTP 缓存，保证改完立刻生效；断网时才回落到缓存
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-store' })
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => undefined);
          return response;
        })
        .catch(() => caches.match(request).then((hit) => hit || caches.match('./index.html')))
    );
    return;
  }

  // 静态资源：先用缓存，同时后台更新
  event.respondWith(
    caches.match(request).then((hit) => {
      const network = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(() => hit);
      return hit || network;
    })
  );
});