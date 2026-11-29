/* Offline shell for Wb.
   Network first, so an update reaches people on their next open instead of sitting
   behind an old cached copy. The cache is only the fallback when there is no signal. */
const CACHE = "wb-87c6f2c7";
const SHELL = [
  "./", "index.html", "styles.css?v=b9bedb55", "app.js?v=79384356", "manifest.webmanifest",
  "icon-192.png", "icon-512.png", "splash-bg.jpg", "splash-bg-small.jpg",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    // cache: "no-cache" revalidates with the server, so the browser's own 10 minute
    // HTTP cache cannot hand back an out of date file
    fetch(req, { cache: "no-cache" })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match("index.html")))
  );
});
