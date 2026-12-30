// ContractorOS Service Worker v3
// Pages always come from the network first, so a new version reaches everyone on their next
// visit. The saved copy is only used when there is no internet connection.

const CACHE_NAME = 'contractoros-v3';
const STATIC_ASSETS = ['/', '/index.html', '/manifest.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting())
  );
});

// Remove old caches. v2 kept showing an old copy of the app, so a browser coming from v2
// also reloads its open pages once to pick up the current version.
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter((name) => name !== CACHE_NAME);
    await Promise.all(old.map((name) => caches.delete(name)));
    await self.clients.claim();
    if (old.includes('contractoros-v2')) {
      const pages = await self.clients.matchAll({ type: 'window' });
      // Not awaited: the reload itself waits for this step to finish.
      pages.forEach((page) => page.navigate(page.url).catch(() => {}));
    }
  })());
});

const save = (request, response) => {
  if (response.ok) {
    const clone = response.clone();
    caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
  }
  return response;
};

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  // Built files have a unique name per version (index-AbC123.js), so a saved copy is never stale.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request).then((r) => save(request, r)))
    );
    return;
  }

  // Everything else, including the app page itself: network first, saved copy if offline.
  event.respondWith(
    fetch(request)
      .then((r) => save(request, r))
      .catch(async () => {
        const isAppPage = request.mode === 'navigate' && url.pathname.startsWith('/app');
        return (await caches.match(request)) || (isAppPage && (await caches.match('/index.html'))) || Response.error();
      })
  );
});

// Handle push notifications
self.addEventListener('push', (event) => {
  const data = event.data?.json() || {};
  const title = data.title || 'ContractorOS Alert';
  const options = {
    body: data.body || 'You have a compliance item that needs attention.',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-72.png',
    tag: 'contractoros-alert',
    renotify: true,
    data: { url: data.url || '/' },
    actions: [
      { action: 'open', title: 'Open ContractorOS' },
      { action: 'dismiss', title: 'Dismiss' },
    ],
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

// Handle notification click
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes('contractoroshub.com') && 'focus' in client) {
          return client.focus();
        }
      }
      return clients.openWindow('/');
    })
  );
});
