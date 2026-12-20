/* 용돈기입장 서비스 워커 — 오프라인에서도 앱 껍데기를 열 수 있게 캐시합니다. */
const CACHE_NAME = 'allowance-pwa-v2';

const PRECACHE_URLS = [
  './',
  './index.html',
  './styles.css?v=2',
  './app.js?v=2',
  './firebase-config.js',
  './firebase-sync.js',
  './security.js',
  './manifest.json',
  './fonts/PretendardVariable.woff2',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
      .catch((err) => console.warn('[sw] precache failed', err))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Firebase SDK 등 다른 출처(CDN·Firestore) 요청은 캐시하지 않고 네트워크로 바로 보냅니다.
  if (url.origin !== self.location.origin) return;

  // 같은 출처: 네트워크 우선, 실패하면(오프라인) 캐시로 대체
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(req, { ignoreSearch: true });
        if (cached) return cached;
        if (req.mode === 'navigate') {
          const fallback = await caches.match('./index.html');
          if (fallback) return fallback;
        }
        return Response.error();
      })
  );
});
