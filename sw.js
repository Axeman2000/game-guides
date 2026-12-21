// Game Guides app worker: one worker for the whole site. Each guide saves itself for offline use
// the first time it is opened, opens from that saved copy instantly, and checks for a newer
// version in the background. Built by home-screen-app/scripts/make_app.py.
const VERSION = '514dff49519b';
const SHELL = ["app.js"]; // shared files; each guide lists its own (page, pictures, fonts) in app-files.json
const SHELL_CACHE = 'shell-' + VERSION;
const scopePath = () => new URL(self.registration.scope).pathname;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL_CACHE)
    .then((c) => c.addAll(SHELL.map((u) => new Request(new URL(u, self.registration.scope), { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('shell-') && k !== SHELL_CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// "oot" for /game-guides/oot/..., "" for the home page
const guideOf = (href) => { const rest = new URL(href).pathname.slice(scopePath().length); return rest.includes('/') ? rest.split('/')[0] : ''; };
const pageKey = (g) => new URL(g ? g + '/' : './', self.registration.scope).href;
const cacheName = (g) => 'guide-' + (g || 'home');
const tell = async (msg) => { for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage(msg); };

async function saveGuide(g, htmlResponse) {
  const base = pageKey(g);
  const c = await caches.open(cacheName(g));
  let list;
  try { list = await (await fetch(base + 'app-files.json', { cache: 'no-store' })).json(); } catch { return false; }
  let ok = true;
  await Promise.all(list.files.map(async (f) => {
    const url = f === './' ? base : new URL(f, base).href;
    try {
      const r = f === './' && htmlResponse ? htmlResponse : await fetch(url, { cache: 'no-store' });
      if (r.ok) await c.put(url, r); else ok = false;
    } catch { ok = false; }
  }));
  if (ok) tell({ type: 'saved', guide: g });
  return ok;
}

// Compare the live page with the copy that was served; only if it changed, save the new
// version (page and pictures) and offer a refresh.
async function checkForUpdate(g, servedText) {
  try {
    const r = await fetch(pageKey(g), { cache: 'no-store' });
    if (!r.ok) return;
    const text = await r.clone().text();
    if (servedText == null) { const hit = await (await caches.open(cacheName(g))).match(pageKey(g)); servedText = hit ? await hit.text() : null; }
    if (servedText !== null && text !== servedText && await saveGuide(g, r)) tell({ type: 'update', guide: g });
  } catch { /* offline or slow: keep the saved copy */ }
}

self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'save') e.waitUntil(saveGuide(d.guide || ''));
  if (d.type === 'check') e.waitUntil(checkForUpdate(d.guide || '', null));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || !url.pathname.startsWith(scopePath())) return;
  if (/\.pdf$/i.test(url.pathname) || req.headers.has('range')) return; // big files stay online-only
  if (req.mode === 'navigate') return e.respondWith(openPage(e, url));
  e.respondWith(asset(req));
});

// Pages: always from the saved copy when there is one (never wait on a slow network).
async function openPage(e, url) {
  const g = guideOf(url.href);
  const rest = url.pathname.slice(scopePath().length);
  const isMain = rest === '' || rest === 'index.html' || rest === g + '/' || rest === g + '/index.html';
  if (!isMain) { // other pages (a second page in a guide's folder, a moved address): fresh, never the guide's copy
    try { return await fetch(e.request.url, { cache: 'no-cache' }); }
    catch { return (await caches.match(e.request, { ignoreSearch: true })) || new Response('', { status: 504 }); }
  }
  const c = await caches.open(cacheName(g));
  const hit = await c.match(pageKey(g));
  if (hit) {
    const servedText = await hit.clone().text(); // read now: the body locks once handed over
    e.waitUntil(checkForUpdate(g, servedText));
    return hit;
  }
  try {
    const r = await fetch(e.request);
    if (r.ok) e.waitUntil(saveGuide(g, r.clone()));
    return r;
  } catch {
    return new Response('<!doctype html><meta name=viewport content="width=device-width"><body style="background:#0b0b0c;color:#ece7da;font:16px system-ui;padding:40px">This guide hasn\'t been saved for offline use yet. Open it once while online.</body>', { headers: { 'content-type': 'text/html' } });
  }
}

// Pictures, fonts and data: saved copy first, otherwise the network (and save it for next time).
async function asset(req) {
  const hit = await caches.match(req, { ignoreSearch: true });
  if (hit) return hit;
  try {
    const r = await fetch(req);
    if (r.ok) { const g = guideOf(req.url); (await caches.open(cacheName(g))).put(req.url.split('?')[0], r.clone()); }
    return r;
  } catch { return new Response('', { status: 504 }); }
}
