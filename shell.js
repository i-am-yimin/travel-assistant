// Public shell only. Do not intercept API, account, configuration or third-party requests.
const version = "xingjian-shell-09a";
const files = [
  "/",
  "/app.js",
  "/account.js",
  "/journey.js",
  "/art.js",
  "/style.css",
  "/tracking.js",
  "/model.js",
  "/providers.js",
  "/ledger.js",
];
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(version);
      await cache.addAll(
        files.map(
          (path) =>
            new Request(new URL(path, self.location.origin), {
              credentials: "omit",
              cache: "reload",
              redirect: "error",
            }),
        ),
      );
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith("xingjian-shell-") && key !== version)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const r = event.request,
    url = new URL(r.url);
  if (
    r.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.search ||
    !files.includes(url.pathname)
  )
    return;
  event.respondWith(
    (async () => {
      try {
        const response = await fetch(r, { signal: AbortSignal.timeout(5000) });
        if (response.status < 500) return response;
      } catch {}
      return (await (await caches.open(version)).match(r)) || Response.error();
    })(),
  );
});
