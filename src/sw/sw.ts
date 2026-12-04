// Service worker. It serves the app offline, keeps the map tiles you've viewed, and receives files that other apps
// share to trig (the manifest's share_target). build/service-worker.ts builds it to dist/sw.js and prepends
// self.__TRIG_SW__: this build's version and the files to precache.
//
// It must not import anything: dist/sw.js runs as a classic script, so the bundle can't contain imports.

declare const self: ServiceWorkerGlobalScope & { __TRIG_SW__: { version: string; files: string[] } };

const { version, files } = self.__TRIG_SW__;

// The origin (<user>.github.io) is shared by every Pages site of the account: only ever touch caches named trig-*.
const SHELL = `trig-shell-${version}`;
const TILES = 'trig-tiles';
const SHARED = 'trig-share'; // read back by src/pwa.ts

const scope = self.registration.scope; // ends in "/"
const at = (path: string) => new URL(path, scope).href;
const INDEX = at('index.html');
const SHARE = at('share');

// Esri tiles (see src/ui/map.ts). They're requested with CORS, so the responses are readable and can be stored.
const TILE = /^https:\/\/server\.arcgisonline\.com\/ArcGIS\/rest\/services\/[^/]+\/MapServer\/tile\//;
const MAX_TILES = 3000; // ~20-40 kB each
const TILE_MAX_AGE = 30 * 24 * 3600 * 1000; // refetch older ones when online, to pick up map updates

self.addEventListener('install', (e) => {
  // cache: 'reload' skips the HTTP cache: GitHub Pages serves everything with max-age=600, and a stale index.html
  // here would point at assets of the previous build.
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(files.map((f) => new Request(at(f), { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('trig-shell-') && key !== SHELL) await caches.delete(key);
    // Control the page that installed us, so it works offline without a reload.
    await self.clients.claim();
  })());
});

// Sent by the page when you choose to reload into a new version.
self.addEventListener('message', (e) => {
  if (e.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method === 'POST' && req.url === SHARE) e.respondWith(receiveShare(req));
  else if (req.method !== 'GET') return;
  else if (req.url.startsWith(scope)) e.respondWith(fromShell(req));
  else if (TILE.test(req.url)) e.respondWith(tile(e));
});

/** The app itself, from the precache: one consistent version until you accept an update. */
async function fromShell(req: Request): Promise<Response> {
  const cache = await caches.open(SHELL);
  const hit = await cache.match(req.mode === 'navigate' ? INDEX : req);
  return hit ?? fetch(req);
}

let tilePuts = 0;

async function tile(e: FetchEvent): Promise<Response> {
  const cache = await caches.open(TILES);
  const hit = await cache.match(e.request.url);
  if (hit && Date.now() - Number(hit.headers.get('x-trig-at')) < TILE_MAX_AGE) return hit;
  try {
    const res = await fetch(e.request);
    // Opaque responses (a page that requested without CORS) are never stored: Chrome counts each as ~7 MB.
    if (res.ok) e.waitUntil(storeTile(cache, e.request.url, res.clone()));
    return res;
  } catch {
    return hit ?? Response.error();
  }
}

async function storeTile(cache: Cache, url: string, res: Response): Promise<void> {
  // Date isn't exposed to CORS readers, so the fetch time goes in a header of our own.
  const headers = new Headers(res.headers);
  headers.set('x-trig-at', String(Date.now()));
  await cache.put(url, new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers }));
  // keys() lists entries in insertion order (a refetched tile moves to the end): drop the oldest past the cap.
  if (++tilePuts % 50 === 0) {
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_TILES)).map((k) => cache.delete(k)));
  }
}

/** A share from another app: keep the files where the page can pick them up, then open the page. */
async function receiveShare(req: Request): Promise<Response> {
  try {
    const form = await req.formData();
    await caches.delete(SHARED);
    const cache = await caches.open(SHARED);
    const shared = form.getAll('files').filter((f): f is File => f instanceof File);
    await Promise.all(shared.map((f, i) => cache.put(at(`share/${i}`), new Response(f, {
      headers: {
        'content-type': f.type || 'application/octet-stream',
        'x-name': encodeURIComponent(f.name),
        'x-modified': String(f.lastModified),
      },
    }))));
  } catch (err) {
    console.error('trig: could not receive shared files', err);
  }
  return Response.redirect(at('?share'), 303);
}

export {};
