// Retire the legacy TopG worker without clearing unrelated origin caches.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => {
  event.waitUntil(self.registration.unregister())
})
