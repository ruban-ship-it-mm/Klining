const VERSION = 'tm-v2';
const SHELL_FILES = ['./', 'index.html', 'manifest.json', 'icon-192.png', 'vendor/supabase.js'];

// ---------- Установка и кэш оболочки ----------
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(VERSION).then(c =>
      // Каждый файл отдельно: один недоступный не ломает весь кэш
      Promise.all(SHELL_FILES.map(u => c.add(u).catch(() => {})))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

// Оболочка: сразу из кэша, в фоне обновляем. Supabase (другой домен) не трогаем.
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(req);

    const net = fetch(req).then(r => {
      if (r.ok && r.type === 'basic') cache.put(req, r.clone());
      return r;
    }).catch(() => null);

    if (cached) {
      e.waitUntil(net);          // дообновить кэш в фоне
      return cached;
    }
    const r = await net;
    return r || new Response('Нет сети', {
      status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  })());
});

// ---------- Push (без изменений) ----------
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json(); } catch { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Task Manager', {
    body: d.body || '',
    icon: 'icon-192.png',
    data: { url: d.url || '#/' },
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '#/', self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(self.registration.scope)) {
        w.postMessage({ url });
        return w.focus();
      }
    }
    return self.clients.openWindow(url);
  })());
});
