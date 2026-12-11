const scope = self.registration.scope;
const prefix = "coil-offline:" + scope + ":";
const cacheName = prefix + "fce057d33ffbe8cf2fd39f6f";
const home = new URL("./", scope).href;
const index = new URL("index.html", scope).href;
const files = ["arena.js","art.js","bot-brain.mjs","client.js","engine.mjs","fruit-art.mjs","glade-world.webp","index.html","night-garden-small.webp","night-garden.webp","peer-room.mjs","peerjs.min.js","rewards.mjs","style.css","trail-wire.mjs","world.mjs"];
const assets = new Set(files.map(name => name === "index.html" ? home : new URL(name, scope).href));

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...assets].map(url => new Request(url, {cache:"reload", redirect:"error"})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  let key = url.href;
  if (request.mode === "navigate") {
    const path = url.origin + url.pathname;
    if (path !== home && path !== index) return;
    key = home;
  } else if (!assets.has(key)) return;
  event.respondWith(caches.match(key, {cacheName}).then(hit => hit || fetch(request)));
});
