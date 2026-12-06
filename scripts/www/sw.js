/* HAOYUN AI 聊天 · Service Worker
   策略：应用外壳预缓存 + 导航请求网络优先并回退到缓存（离线可用）
        静态资源（图片/图标）缓存优先，其它同源资源缓存优先后台更新 */
const VERSION = 'v2';
const CACHE = 'haoyun-ai-' + VERSION;
const APP_SHELL = './HAOYUN_AI聊天_朋友圈删除功能版_KouriChat整合版_已整合_iOS适配版.html';

const CORE = [
  './',
  APP_SHELL,
  './manifest.json',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png'
];

const STICKER_FILES = [
  '抱抱，开心', '不关我事', '嘿嘿，我开心', '好主意！好的好的', '惊讶，啊！',
  '哇！高兴和羡慕', '气鼓鼓', '偷笑', '绝望', '耶！开心',
  '指责', '倍感压力', '怎么了？', '表面一套背后一套'
].map(n => './表情包/{标准表情包：' + n + '}.jpg');

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(CORE.map(url =>
      cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
    ));
    await Promise.all(STICKER_FILES.map(url => cache.add(url).catch(() => {})));
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    if (self.registration.navigationPreload) {
      try { await self.registration.navigationPreload.disable(); } catch (e) {}
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

const isImage = req => {
  if (req.destination === 'image') return true;
  return /\.(png|jpe?g|webp|gif|svg|ico|bmp|avif)$/i.test(new URL(req.url).pathname);
};

async function networkFirstNavigation(req) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = await fetch(req);
    if (fresh && fresh.ok) cache.put(APP_SHELL, fresh.clone()).catch(() => {});
    return fresh;
  } catch (err) {
    const hit = (await cache.match(req)) || (await cache.match(APP_SHELL)) || (await cache.match('./'));
    if (hit) return hit;
    return new Response(
      '<!DOCTYPE html><meta charset="utf-8"><title>离线</title><body style="font-family:-apple-system,sans-serif;padding:40px;text-align:center;color:#666">当前处于离线状态，且还没有缓存页面。请联网后重新打开一次。</body>',
      { headers: { 'Content-Type': 'text/html; charset=utf-8' }, status: 503 }
    );
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req, { ignoreSearch: true });
  if (hit) return hit;
  try {
    const fresh = await fetch(req);
    if (fresh && (fresh.ok || fresh.type === 'opaque')) cache.put(req, fresh.clone()).catch(() => {});
    return fresh;
  } catch (err) {
    return hit || Response.error();
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  const network = fetch(req).then(res => {
    if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
    return res;
  }).catch(() => null);
  return hit || (await network) || Response.error();
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/sw.js')) return;

  if (req.mode === 'navigate' || req.destination === 'document') {
    event.respondWith(networkFirstNavigation(req));
    return;
  }
  if (isImage(req)) {
    event.respondWith(cacheFirst(req));
    return;
  }
  event.respondWith(staleWhileRevalidate(req));
});
