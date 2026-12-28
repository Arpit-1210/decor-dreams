// Receives photos shared from WhatsApp. It does not cache the app, so updates always show at once.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'POST' || url.origin !== location.origin || url.pathname !== '/share') return
  e.respondWith((async () => {
    try {
      const file = (await e.request.formData()).getAll('photo').find(f => f.size)
      if (file) await (await caches.open('shared')).put('/shared-photo', new Response(file, { headers: { 'content-type': file.type || 'image/jpeg' } }))
    } catch {}
    return Response.redirect('/?shared=1#find', 303)
  })())
})
