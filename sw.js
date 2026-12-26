// Offline support. The program is saved on the first visit, each circuit when it is first driven (or all of them from
// Settings, System). A new version takes over as soon as it is saved, so one reload shows it;
// circuits have a store of their own and are fetched again only when they have changed.
const V = 'ca540c2822', NAME = 'curva-gt3-' + V, MAPS = 'curva-gt3-maps-d4fd0440fa';
const CORE = ["fonts/barlow-condensed-latin-600-normal.woff2", "fonts/barlow-condensed-latin-700-italic.woff2", "fonts/barlow-condensed-latin-700-normal.woff2", "fonts/barlow-condensed-latin-800-italic.woff2", "fonts/barlow-condensed-latin-ext-600-normal.woff2", "fonts/barlow-condensed-latin-ext-700-italic.woff2", "fonts/barlow-condensed-latin-ext-700-normal.woff2", "fonts/barlow-condensed-latin-ext-800-italic.woff2", "fonts/barlow-latin-500-normal.woff2", "fonts/barlow-latin-600-normal.woff2", "fonts/barlow-latin-ext-500-normal.woff2", "fonts/barlow-latin-ext-600-normal.woff2", "icons/apple-180.png", "icons/icon-192.png", "icons/icon-512.png", "icons/mask-512.png", "index.html", "js/ai.js", "js/app.js", "js/audio.js", "js/car.js", "js/career.js", "js/cars.js", "js/cockpit.js", "js/commentary.js", "js/engine-dsp.js", "js/engine-worklet.js", "js/engineer.js", "js/fx.js", "js/game.js", "js/i18n.js", "js/input.js", "js/music.js", "js/online.js", "js/outlines.js", "js/pace.js", "js/photo.js", "js/physics.js", "js/pit.js", "js/podium.js", "js/post.js", "js/profile.js", "js/race.js", "js/replay.js", "js/scenery.js", "js/studio.js", "js/track-barcelona.js", "js/track-bathurst.js", "js/track-data.js", "js/track-imola.js", "js/track-lemans.js", "js/track-nordschleife.js", "js/track-nurburgring.js", "js/track-silverstone.js", "js/track-spa.js", "js/track-suzuka.js", "js/track-zandvoort.js", "js/track.js", "js/tracks.js", "js/verify.js", "js/weather.js", "js/words.js", "js/world.js", "lib/three.min.js", "manifest.webmanifest"];
const MORE = ["assets/barcelona/env.json", "assets/barcelona/landcover.png", "assets/bathurst/env.json", "assets/bathurst/landcover.png", "assets/env.json", "assets/imola/env.json", "assets/imola/landcover.png", "assets/landcover.png", "assets/lemans/env.json", "assets/lemans/landcover.png", "assets/nordschleife/env.json", "assets/nordschleife/landcover.png", "assets/nurburgring/env.json", "assets/nurburgring/landcover.png", "assets/silverstone/env.json", "assets/silverstone/landcover.png", "assets/spa/env.json", "assets/spa/landcover.png", "assets/suzuka/env.json", "assets/suzuka/landcover.png", "assets/zandvoort/env.json", "assets/zandvoort/landcover.png"];
const url = (p) => new URL(p, self.registration.scope).href;
self.addEventListener('install', (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(['./', ...CORE].map((p) => new Request(url(p), { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const first = 'curva-gt3-caf25b8556'; // (the first version kept its circuits, the same as these, with the program)
  if (MAPS === 'curva-gt3-maps-d4fd0440fa' && await caches.has(first)) { const a = await caches.open(first), b = await caches.open(MAPS); for (const p of MORE) { const r = await a.match(url(p)); if (r) await b.put(url(p), r); } }
  for (const k of await caches.keys()) if (k.startsWith('curva-gt3-') && k !== NAME && k !== MAPS) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || !u.href.startsWith(self.registration.scope) || u.pathname.includes('/licences/') || u.pathname.endsWith('/update.html')) return;
  u.search = u.hash = '';
  e.respondWith((async () => {
    const c = await caches.open(u.href.startsWith(url('assets/')) ? MAPS : NAME), hit = await c.match(u.href); if (hit) return hit;
    const res = await fetch(r); if (res.ok && res.status === 200) e.waitUntil(c.put(u.href, res.clone()).catch(() => {}));
    return res;
  })());
});
self.addEventListener('message', (e) => {
  if (e.data !== 'save-all') return;
  e.waitUntil((async () => {
    const say = (m) => e.source && e.source.postMessage(m);
    try {
      const c = await caches.open(MAPS); let n = 0;
      for (const p of MORE) { if (!(await c.match(url(p)))) await c.add(new Request(url(p), { cache: 'reload' })); say({ saved: Math.round(100 * ++n / MORE.length) }); }
    } catch (_) { say({ failed: true }); }
  })());
});
