// Game Guides app helper (shared by every guide). Saves the open guide for offline use, shows
// how to install it, offers a refresh when a newer version is ready, and helps move ticks
// from Safari into the installed app. Everything is optional: the guide works without it.
(() => {
  const html = document.documentElement;
  const guide = html.dataset.guide || '';
  const key = html.dataset.key || '';
  const standalone = html.classList.contains('standalone');
  const ua = navigator.userAgent;
  const isIOS = /iP(hone|od|ad)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const mem = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
  const hasTicks = () => { try { const s = JSON.parse(mem.get(key) || 'null'); const d = s && s.done; return !!d && (Array.isArray(d) ? d.length : Object.keys(d).length) > 0; } catch { return false; } };

  // Open the guide's own backup controls: a visible "Back up" button if there is one, otherwise
  // bring visible "Restore" controls into view (some guides show them inline), otherwise the hidden button.
  function openBackup() {
    const all = [...document.querySelectorAll('button,a,[role=button]')].filter((b) => !b.closest('.appbar'));
    const vis = (b) => !!b.offsetParent;
    const openers = [document.getElementById('bkopen'), ...all.filter((b) => /^\s*back\s*up\b/i.test(b.textContent))].filter(Boolean);
    const restore = all.find((b) => vis(b) && /restore/i.test(b.textContent));
    const b = openers.find(vis);
    if (b) return b.click();
    if (restore) { restore.scrollIntoView({ block: 'center' }); return restore.focus(); }
    openers[0]?.click();
  }

  // One bar at a time, at the bottom, above the home indicator.
  let bar = null;
  function show(id, text, actions, opts = {}) {
    if (bar && bar.dataset.id === id) return;
    if (bar && !opts.replace && bar.dataset.prio > (opts.prio || 0)) return;
    if (bar) bar.remove();
    bar = document.createElement('div');
    bar.className = 'appbar'; bar.dataset.id = id; bar.dataset.prio = opts.prio || 0;
    bar.setAttribute('role', 'status');
    const p = document.createElement('p'); p.innerHTML = text; bar.append(p);
    const row = document.createElement('div');
    for (const [label, fn, main] of actions) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (main) b.className = 'main';
      b.addEventListener('click', () => { fn && fn(); close(); });
      row.append(b);
    }
    bar.append(row); document.body.append(bar);
  }
  function close() { if (bar) { bar.remove(); bar = null; } }

  // 1. Updates
  const showUpdate = () => show('update', '<b>A newer version of this guide is ready.</b> Your ticks stay.', [['Refresh', () => location.reload(), true], ['Later']], { prio: 3, replace: true });
  if ('serviceWorker' in navigator) {
    const sw = navigator.serviceWorker;
    let shellURL = sw.controller && sw.controller.scriptURL;
    sw.addEventListener('controllerchange', () => {
      const now = sw.controller && sw.controller.scriptURL;
      if (shellURL && now === shellURL) showUpdate(); // same worker, new version
      shellURL = shellURL || now;                     // first install or handover: nothing new
    });
    sw.addEventListener('message', (e) => {
      const d = e.data || {};
      if (d.guide !== guide) return;
      if (d.type === 'update') showUpdate();
      if (d.type === 'saved') { html.classList.add('saved-offline'); mem.set('gg-saved-' + guide, '1'); }
    });
    const ask = (type) => sw.getRegistration().then((r) => { if (!r) return; if (type === 'check') r.update().catch(() => {}); (r.active || r.waiting || r.installing)?.postMessage({ type, guide }); }).catch(() => {});
    sw.ready.then(() => ask('save'));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) ask('check'); });
    setInterval(() => ask('check'), 3600e3);
  }

  // 2. Installing
  const hintKey = 'gg-app-hint-' + guide;
  if (!standalone && !mem.get(hintKey)) {
    if (isIOS && navigator.maxTouchPoints > 0) {
      setTimeout(() => show('install', '<b>Use this guide as an app:</b> tap Share <span class="shr" aria-label="Share icon"></span> then <b>Add to Home Screen</b>. It works offline too.', [['Got it', () => mem.set(hintKey, '1'), true]], { prio: 1 }), 2500);
    }
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      show('install', '<b>Install this guide as an app</b> for its own icon and offline use.', [['Install', () => e.prompt(), true], ['Not now', () => mem.set(hintKey, '1')]], { prio: 1 });
    });
  }

  // 3. First launch of the installed app: ticks from Safari live in Safari.
  if (standalone && key && !mem.get('gg-moved-' + guide) && !hasTicks()) {
    setTimeout(() => show('move', '<b>Played in Safari before?</b> Ticks don\'t move over by themselves: in Safari tap <b>Back up progress</b> and copy the code, then paste it here under <b>Restore</b>.',
      [['Back up / Restore', () => { mem.set('gg-moved-' + guide, '1'); openBackup(); }, true], ['Not needed', () => mem.set('gg-moved-' + guide, '1')]], { prio: 2 }), 800);
  }

  // 4. Offline
  const pill = document.createElement('div'); pill.className = 'offpill'; pill.textContent = 'Offline · saved copy'; pill.hidden = navigator.onLine; document.body.append(pill);
  addEventListener('online', () => { pill.hidden = true; }); addEventListener('offline', () => { pill.hidden = false; });
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href$=".pdf"]');
    if (a && !navigator.onLine) { e.preventDefault(); e.stopPropagation(); show('pdf', 'The PDF needs a connection. The map and walkthrough work offline.', [['OK', null, true]], { prio: 2, replace: true }); }
  }, true); // capture: runs before the guide's own handlers
})();
