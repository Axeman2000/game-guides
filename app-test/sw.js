// Retired: this was the test version of the Ocarina of Time app. It clears the test copy, moves any
// open window to the real guide, and removes itself. The real guides use /game-guides/sw.js.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) {
    const c = await caches.open(k);
    for (const r of await c.keys()) if (r.url.includes('/app-test/')) await c.delete(r);
    if (k.startsWith('shell-') && !(await c.keys()).length) await caches.delete(k);
  }
  const real = new URL('../oot/', self.registration.scope).href;
  for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) c.navigate(real).catch(() => {});
  await self.registration.unregister();
})()));
