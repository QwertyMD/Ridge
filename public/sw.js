// Keeps the app itself available offline, so files on this device still play.
// Music and covers from other hosts are never stored here.
const CACHE = 'ridge-shell-1'

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/icon.svg', '/manifest.webmanifest'])).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ridge-shell-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

const keep = (key, response) => {
  if (response.ok) {
    const copy = response.clone()
    void caches.open(CACHE).then((c) => c.put(key, copy))
  }
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then((r) => keep('/', r)).catch(() => caches.match('/')))
  } else if (url.pathname.startsWith('/assets/')) {
    // Hashed names never change content.
    event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request).then((r) => keep(request, r))))
  } else {
    event.respondWith(fetch(request).then((r) => keep(request, r)).catch(() => caches.match(request)))
  }
})
