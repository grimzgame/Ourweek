/* 우리의 주간 — 오프라인 캐시
 *
 * 원칙: 화면 껍데기(index.html / css / js)가 서로 다른 버전으로 섞이면 안 됩니다.
 *  - index.html 은 js·css 를 ?v=빌드번호 로 부릅니다. (새 빌드 = 새 주소 = 브라우저 캐시를 아예 안 탐)
 *  - 여기서는 항상 네트워크를 먼저 확인합니다. (HTML 은 no-store, 나머지는 no-cache 로 재검증)
 *  - 새 워커는 바로 대기열을 건너뛰고(skipWaiting) 기존 화면을 즉시 인계하며(clients.claim),
 *    옛 버전 캐시는 activate 에서 전부 지웁니다.
 */
const VERSION = 'v21';
const CACHE = 'ourweek-v22';   // 버전 올릴 때 여기와 index.html 의 ?v= 를 함께 올립니다

const SHELL = [
  './',
  './index.html',
  './css/styles.css?v=22',
  './js/app.js?v=22',
  './js/store.js?v=22',
  './firebase-config.js?v=22',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE);
      // cache: 'reload' 로 HTTP 캐시를 건너뛰고 서버의 최신 파일을 담습니다.
      await cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })));
    } catch (e) {
      // 일부 파일이 없어도 설치는 계속합니다. (없으면 네트워크 우선이라 영향 없음)
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   // Firebase 등 외부 요청은 그대로 통과

  // 1) 화면 이동: 네트워크 우선(캐시 무시) → 실패하면 저장해 둔 껍데기
  if (req.mode === 'navigate' || url.pathname.endsWith('/')) {
    event.respondWith((async () => {
      try {
        const res = await fetch(req, { cache: 'no-store' });
        if (res && res.ok) {
          const cache = await caches.open(CACHE);
          cache.put('./index.html', res.clone()).catch(() => {});
        }
        return res;
      } catch (e) {
        const cache = await caches.open(CACHE);
        return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
      }
    })());
    return;
  }

  // 2) 껍데기 파일: 네트워크 우선 + 재검증(no-cache) → 실패하면 캐시
  const isShell = /\.(?:html|css|js|json|svg|png|webp|ico)$/.test(url.pathname);
  if (!isShell) return;

  event.respondWith((async () => {
    try {
      const res = await fetch(req, { cache: 'no-cache' });
      if (res && res.ok) {
        const cache = await caches.open(CACHE);
        cache.put(req, res.clone()).catch(() => {});
      }
      return res;
    } catch (e) {
      const hit = await caches.match(req);
      if (hit) return hit;
      if (req.destination === 'document') {
        const cache = await caches.open(CACHE);
        const shell = (await cache.match('./index.html')) || (await cache.match('./'));
        if (shell) return shell;
      }
      return Response.error();
    }
  })());
});
