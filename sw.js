const CACHE_NAME = 'sage-v1';

const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/style.css',
  '/css-part3.css',
  '/css-part4.css',
  '/css-enhancements.css',
  '/app.js',
  '/manifest.json',
  '/icons/icon.svg'
];

const CDN_ORIGINS = [
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'cdnjs.cloudflare.com',
  'cdn.jsdelivr.net',
  'ka-f.fontawesome.com'
];

function isCDNRequest(url) {
  return CDN_ORIGINS.some(origin => url.hostname.includes(origin));
}

function isAPIRequest(url) {
  return url.pathname.startsWith('/api/');
}

// ----------------------------
// Install Event: Pre-cache static assets
// ----------------------------
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting())
  );
});

// ----------------------------
// Activate Event: Clean up old caches
// ----------------------------
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

// ----------------------------
// Fetch Event: Routing strategies
// ----------------------------
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);

  // API requests: Network-first
  if (isAPIRequest(url)) {
    event.respondWith(networkFirst(event.request));
    return;
  }

  // CDN requests: Stale-while-revalidate
  if (isCDNRequest(url)) {
    event.respondWith(staleWhileRevalidate(event.request));
    return;
  }

  // Static assets: Cache-first
  event.respondWith(cacheFirst(event.request));
});

// ----------------------------
// Strategy: Network-first (API)
// ----------------------------
async function networkFirst(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, response.clone());
    }
    return response;
  } catch (err) {
    const cached = await caches.match(request);
    if (cached) {
      return cached;
    }
    return new Response(
      JSON.stringify({ error: 'Offline', message: 'لا يوجد اتصال بالإنترنت' }),
      { status: 503, headers: { 'Content-Type': 'application/json' } }
    );
  }
}

// ----------------------------
// Strategy: Cache-first (Static assets)
// ----------------------------
async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) {
    return cached;
  }
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, response.clone());
    }
    return response;
  } catch (err) {
    return new Response('Offline', { status: 503 });
  }
}

// ----------------------------
// Strategy: Stale-while-revalidate (CDN)
// ----------------------------
async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);

  const fetchPromise = fetch(request)
    .then(response => {
      if (response.ok) {
        cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => cached);

  return cached || fetchPromise;
}

// ----------------------------
// Push Event: Handle push notifications
// ----------------------------
self.addEventListener('push', event => {
  let data = {};
  try {
    data = event.data.json();
  } catch (e) {
    data = {
      title: 'SAGE',
      body: event.data ? event.data.text() : 'إشعار جديد'
    };
  }

  const actions = [];
  if (data.type === 'approval') {
    actions.push(
      { action: 'approve', title: 'موافقة' },
      { action: 'reject', title: 'رفض' }
    );
  } else if (data.type === 'delivery') {
    actions.push(
      { action: 'track', title: 'تتبع الشحنة' }
    );
  }

  const options = {
    body: data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-72.png',
    dir: 'rtl',
    lang: 'ar',
    vibrate: [200, 100, 200],
    data: {
      url: data.url || '/'
    },
    actions: actions
  };

  event.waitUntil(
    self.registration.showNotification(data.title || 'SAGE', options)
  );
});

// ----------------------------
// Notification Click Event
// ----------------------------
self.addEventListener('notificationclick', event => {
  event.notification.close();

  const targetUrl = event.notification.data && event.notification.data.url
    ? event.notification.data.url
    : '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then(windowClients => {
        for (const client of windowClients) {
          if (client.url === targetUrl && 'focus' in client) {
            return client.focus();
          }
        }
        return clients.openWindow(targetUrl);
      })
  );
});
