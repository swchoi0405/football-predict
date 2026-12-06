// network-first: 항상 최신 코드를 먼저 받고, 오프라인일 때만 캐시를 쓴다.
const PREFIX = "football-predict-";
const CACHE = PREFIX + "v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // Firebase 등 외부 요청은 건드리지 않음
  e.respondWith((async () => {
    try {
      const res = await fetch(e.request, { cache: "no-cache" });
      if (res.ok) (await caches.open(CACHE)).put(e.request, res.clone());
      return res;
    } catch {
      return (await caches.match(e.request)) || Response.error();
    }
  })());
});
