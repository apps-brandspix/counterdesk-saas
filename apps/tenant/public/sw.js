// Counter Desk Tenant PWA Service Worker
// Never caches /api/* or /admin/* responses.
const CACHE_VERSION = new URL(self.location.href).searchParams.get('v') || 'v3';
const CACHE_NAME = `counterdesk-tenant-${CACHE_VERSION}`;
const SHELL_ASSETS = [
  '/app/today',
  '/app/offline',
  '/app/manifest.webmanifest',
  '/app/icon.svg',
  '/app/icons/icon-192.png',
  '/app/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(SHELL_ASSETS.map((url) => cache.add(url))),
    ),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('counterdesk-tenant-') && k !== CACHE_NAME)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/admin/')
  ) {
    return;
  }

  // Cache-first for hashed static assets and icons
  if (
    url.pathname.startsWith('/app/_next/static/') ||
    url.pathname.startsWith('/app/icons/')
  ) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) {
          return cached;
        }
        return fetch(event.request).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            void caches.open(CACHE_NAME).then((c) => c.put(event.request, copy));
          }
          return res;
        });
      }),
    );
    return;
  }

  // Network-first for HTML navigations with /app/offline fallback
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            void caches.open(CACHE_NAME).then((c) => c.put(event.request, copy));
          }
          return res;
        })
        .catch(() =>
          caches
            .match(event.request)
            .then((cached) => cached || caches.match('/app/offline')),
        ),
    );
    return;
  }

  // Network-first with cache fallback for other same-origin GETs
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          void caches.open(CACHE_NAME).then((c) => c.put(event.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(event.request)),
  );
});

self.addEventListener('push', (event) => {
  if (!event.data) {
    return;
  }
  const payload = (() => {
    try {
      return event.data.json();
    } catch {
      return { title: 'Counter Desk', body: event.data.text() };
    }
  })();
  event.waitUntil(
    self.registration.showNotification(payload.title || 'Counter Desk', {
      body: payload.body || '',
      icon: '/app/icons/icon-192.png',
      badge: '/app/icons/icon-192.png',
      data: { url: payload.url || '/app/today' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/app/today';
  event.waitUntil(self.clients.openWindow(targetUrl));
});
