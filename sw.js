// Lives at the top of the site because a service worker only reaches files at or below its own folder;
// the tools register it for Tools/ only.
// Offline support for Build_Calculator.html, Skill_Calculator.html and Equipment_Finder.html.
// Page and JSON: saved copy first, so pages open at once. A newer version is fetched in the background,
// and the page is told so it can offer a reload (see App/tools-nav.js).
// Icons and fonts: saved copy first, refreshed in the background.
importScripts('App/icon-files.js');

const CACHE = 'build-calc-v9';
// Pictures live in their own cache, which updates don't throw away, so they are only downloaded once.
const PICTURES = 'tool-pictures';
const CORE = ['Tools/Build_Calculator.html', 'Tools/Skill_Calculator.html', 'Tools/Equipment_Finder.html',
  'JSON/Weapons.json', 'JSON/Artifacts.json', 'JSON/Skills.json', 'JSON/Items.json',
  'App/icon-files.js', 'App/tools-nav.js', 'App/tools-icons.js'];

// Emoji used on the Build Calculator's share card.
const SHARE_EMOJI = ['1f377', '1f525', '1f300', '1f30b', '1f311', '1f3af', '1f40c', '1f49c', '1f4a0', '1f4a5', '1f4a7', '1f4a8', '1f530', '1f536', '1f607', '1f608', '1f628', '1f6e1', '1fabe', '23f1', '2620', '2694', '26a1', '2744'];

// Every weapon, artifact and item icon, read from the game data. A missing one must not stop the install.
async function saveIcons(data){
  const cache = await caches.open(PICTURES);
  const read = async n => (await data.match(`JSON/${n}.json`)).json();
  const [weapons, sets, items] = await Promise.all([read('Weapons'), read('Artifacts'), read('Items')]);
  const urls = weapons.map(w => w.icon && `Textures/Weapons/${w.icon}`)
    .concat(sets.flatMap(s => Object.values(s.pieces || {}).map(p => p.icon && `Textures/Artifacts/${p.icon}`)))
    .concat(Object.values(items).map(i => i.icon && `Textures/Items/${self.ITEM_ICON_FILES[i.icon] || i.icon}`))
    .concat(SHARE_EMOJI.map(n => `Textures/Emoji/${n}.png`))
    .filter(Boolean);
  // A picture an older version already saved is copied over rather than downloaded again.
  await Promise.allSettled(urls.map(async u => {
    if(await cache.match(u)) return;
    const old = await caches.match(u);
    if(old) await cache.put(u, old); else await cache.add(u);
  }));
}

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(async cache => {
    // 'reload' skips the browser's own cache, so a new install never saves an old copy.
    await cache.addAll(CORE.map(u => new Request(u, {cache: 'reload'})));
    await saveIcons(cache).catch(() => {});
    await self.skipWaiting();
  }));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('build-calc-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function save(request, response, name = CACHE){
  if(response.ok || response.type === 'opaque'){
    const cache = await caches.open(name);
    await cache.put(request, response.clone());
  }
  return response;
}

// One list per open page of the background checks made for it: each resolves to true if the file changed.
const checks = new Map();

async function refresh(request, cached){
  // 'no-cache' asks the server every time instead of trusting the browser's own 10 minute copy.
  const response = await fetch(request.url, {cache: 'no-cache'});
  const old = cached && response.ok ? await cached.text() : null;
  await save(request, response);
  return {response, changed: old !== null && old !== await (await caches.match(request, {ignoreSearch: true})).text()};
}

function savedFirst(e){
  const id = e.resultingClientId || e.clientId;
  const found = caches.match(e.request, {ignoreSearch: true});
  const update = found.then(cached => refresh(e.request, cached && cached.clone()));
  const changed = update.then(u => u.changed, () => false);
  if(!checks.has(id)) checks.set(id, []);
  checks.get(id).push(changed);
  e.waitUntil(changed);
  e.respondWith(found.then(cached => cached || update.then(u => u.response)));
}

// The page asks once it has loaded; answer when its checks have finished.
self.addEventListener('message', e => {
  if(!e.data || e.data.type !== 'check-updates') return;
  const list = checks.get(e.source.id) || [];
  checks.delete(e.source.id);
  e.waitUntil(Promise.all(list).then(results => {
    if(results.includes(true)) e.source.postMessage({type: 'updated'});
  }));
});

async function cacheFirst(e){
  const pictures = await caches.open(PICTURES);
  const cached = await pictures.match(e.request) || await caches.match(e.request);
  const network = fetch(e.request).then(r => save(e.request, r, PICTURES));
  e.waitUntil(network.catch(() => {}));
  return cached || network;
}

self.addEventListener('fetch', e => {
  if(e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if(/\/((Build|Skill)_Calculator|Equipment_Finder)\.html$|\/(icon-files|tools-nav|tools-icons)\.js$|\/JSON\/(Weapons|Artifacts|Skills|Items)\.json$/.test(url.pathname)) savedFirst(e);
  else if(url.pathname.includes('/Textures/') || /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) e.respondWith(cacheFirst(e));
});
