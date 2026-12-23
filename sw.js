// Overload offline copy. Keeps every file of the app on the phone, so it opens
// instantly and with no signal, and quietly picks up new versions when online.
const VERSION = 'overload-v1.0';
const FILES = ['./', './index.html', './manifest.webmanifest', './apple-touch-icon.png', './icon-192.png', './icon-512.png'];

// Safari refuses to show a redirected response for a page load, so store a clean copy.
const clean = r => r.redirected
  ? r.blob().then(b => new Response(b, { status: r.status, statusText: r.statusText, headers: r.headers }))
  : r;

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(VERSION)
      .then(c => Promise.all(FILES.map(f =>
        fetch(f, { cache: 'reload' }).then(clean).then(r => {
          if (!r.ok) throw new Error('Could not save ' + f);
          return c.put(f, r);
        }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('overload-') && k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Refresh the saved copy of a file in the background. Only good answers replace
// the saved copy, so an outage or error page can never blank the app.
function refresh(req, key) {
  return fetch(req, { cache: 'no-store' }).then(clean).then(r => {
    if (r.ok) return caches.open(VERSION).then(c => c.put(key, r.clone())).then(() => r);
    return r;
  });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (req.mode === 'navigate') {
    // Opening the app: show the saved copy straight away, update it for next time.
    e.respondWith(
      caches.match('./index.html').then(saved => {
        const fresh = refresh('./index.html', './index.html').catch(() => null);
        if (saved) { e.waitUntil(fresh); return saved; }
        return fresh.then(r => r || new Response('<h1>Overload needs internet the first time it opens.</h1>', { headers: { 'Content-Type': 'text/html' } }));
      })
    );
    return;
  }

  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(saved => {
      const fresh = refresh(req, req).catch(() => null);
      if (saved) { e.waitUntil(fresh); return saved; }
      return fresh.then(r => r || new Response('', { status: 504 }));
    })
  );
});
