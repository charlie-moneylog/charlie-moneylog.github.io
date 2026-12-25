/* Keeps the app itself on the phone so it opens fast and with no signal. The log never goes through here. */
const VERSION = "ml-2026.12.25-1";
const FILES = ["./", "index.html", "styles.css", "app.js", "config.js", "manifest.webmanifest", "fonts/sofia-sans.woff2", "fonts/sofia-sans-extra-condensed.woff2", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];
self.addEventListener("install", e => e.waitUntil((async () => {
  const c = await caches.open(VERSION);
  await c.addAll(FILES.map(f => new Request(f, { cache: "reload" })));
  await self.skipWaiting();
})()));
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("ml-") && k !== VERSION) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(VERSION), key = req.mode === "navigate" ? "index.html" : req;
    try {
      const res = await Promise.race([fetch(req, { cache: "no-cache" }), new Promise((_, no) => setTimeout(() => no(new Error("slow")), 4000))]);
      if (res.ok) c.put(key, res.clone());
      return res;
    } catch (err) { return (await c.match(key, { ignoreSearch: true })) || fetch(req); }
  })());
});
