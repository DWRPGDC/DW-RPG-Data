// Offline support for Build_Calculator.html, Skill_Calculator.html and Equipment_Finder.html.
// Page and JSON: network first, so updates show up; the saved copy is used offline or on a very slow connection.
// Icons and fonts: saved copy first, refreshed in the background.
importScripts('icon-files.js');

const CACHE = 'build-calc-v5';
const CORE = ['Build_Calculator.html', '../JSON/Weapons.json', '../JSON/Artifacts.json', '../JSON/Skills.json',
  'Skill_Calculator.html', '../JSON/Items.json', 'icon-files.js', 'tools-nav.js', 'tools-icons.js',
  'Equipment_Finder.html'];
const SLOW_MS = 4000;

// Every weapon, artifact and item icon, read from the game data. A missing one must not stop the install.
async function saveIcons(cache){
  const read = async n => (await cache.match(`../JSON/${n}.json`)).json();
  const [weapons, sets, items] = await Promise.all([read('Weapons'), read('Artifacts'), read('Items')]);
  const urls = weapons.map(w => w.icon && `../Textures/Weapons/${w.icon}`)
    .concat(sets.flatMap(s => Object.values(s.pieces || {}).map(p => p.icon && `../Textures/Artifacts/${p.icon}`)))
    .concat(Object.values(items).map(i => i.icon && `../Textures/Items/${self.ITEM_ICON_FILES[i.icon] || i.icon}`))
    .filter(Boolean);
  await Promise.allSettled(urls.map(u => cache.add(u)));
}

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(async cache => {
    await cache.addAll(CORE);
    await saveIcons(cache).catch(() => {});
    await self.skipWaiting();
  }));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('build-calc-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function save(request, response){
  if(response.ok || response.type === 'opaque'){
    const cache = await caches.open(CACHE);
    await cache.put(request, response.clone());
  }
  return response;
}

async function networkFirst(e){
  const cached = await caches.match(e.request, {ignoreSearch: true});
  const network = fetch(e.request).then(r => save(e.request, r));
  e.waitUntil(network.catch(() => {}));
  if(!cached) return network;
  const slow = new Promise(resolve => setTimeout(() => resolve(cached), SLOW_MS));
  // A server error is treated like being offline.
  return Promise.race([network.then(r => r.ok ? r : cached, () => cached), slow]);
}

async function cacheFirst(e){
  const cached = await caches.match(e.request);
  const network = fetch(e.request).then(r => save(e.request, r));
  e.waitUntil(network.catch(() => {}));
  return cached || network;
}

self.addEventListener('fetch', e => {
  if(e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if(/\/((Build|Skill)_Calculator|Equipment_Finder)\.html$|\/(icon-files|tools-nav|tools-icons)\.js$|\/JSON\/(Weapons|Artifacts|Skills|Items)\.json$/.test(url.pathname)) e.respondWith(networkFirst(e));
  else if(url.pathname.includes('/Textures/') || /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) e.respondWith(cacheFirst(e));
});
