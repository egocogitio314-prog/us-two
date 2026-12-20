// Us two service worker: offline app shell + Firebase Cloud Messaging.
const V = 'us-two-v1';
const SHELL = [
  './', './index.html', './config.js', './manifest.webmanifest',
  './icon-192.png', './icon-512.png', './apple-touch-icon.png',
  './vendor/firebase-app-compat.js', './vendor/firebase-app-check-compat.js',
  './vendor/firebase-auth-compat.js', './vendor/firebase-firestore-compat.js',
  './vendor/firebase-messaging-compat.js'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== V).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Our own files: try the network first so updates show up, fall back to the cache offline.
  if (url.origin === location.origin) {
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(V).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
    return;
  }
  // Fonts: cache first, they never change.
  if (url.hostname === 'fonts.gstatic.com' || url.hostname === 'fonts.googleapis.com') {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      const copy = res.clone(); caches.open(V).then(c => c.put(req, copy)); return res;
    })));
  }
  // Everything else (Firebase, Google sign-in) goes straight to the network.
});

// Push notifications (Firebase Cloud Messaging).
try {
  importScripts('./config.js', './vendor/firebase-app-compat.js', './vendor/firebase-messaging-compat.js');
  if (self.APP_CONFIG && self.APP_CONFIG.messagingSenderId) {
    firebase.initializeApp(self.APP_CONFIG);
    firebase.messaging(); // shows messages that carry a notification payload
  }
} catch (err) { /* messaging not available: offline features still work */ }

self.addEventListener('notificationclick', e => {
  const link = (e.notification.data && (e.notification.data.link || (e.notification.data.FCM_MSG && e.notification.data.FCM_MSG.notification && e.notification.data.FCM_MSG.notification.click_action))) || './';
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if ('focus' in c) { c.navigate && c.navigate(link); return c.focus(); }
    return self.clients.openWindow(link);
  }));
});
