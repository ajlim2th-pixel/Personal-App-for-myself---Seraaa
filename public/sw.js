const PREFIX = "emerald-command-center-";
const CACHE = `${PREFIX}v1`;
const SHELL = "/";
const PUBLIC_FILES = [
  "/manifest.json",
  "/icons/command-center.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
];

function isBuildAsset(url) {
  return url.origin === self.location.origin &&
    url.pathname.startsWith("/_next/static/");
}

function publicRequest(url) {
  return new Request(url, {
    credentials: "omit",
    cache: "reload",
  });
}

async function saveShell(cache) {
  // Fetch a fresh anonymous HTML document, independently of user navigation.
  const response = await fetch(publicRequest(new URL(SHELL, self.location.origin)));
  if (
    !response.ok ||
    response.redirected ||
    !response.headers.get("content-type")?.includes("text/html")
  ) {
    throw new Error("Could not fetch the public application shell.");
  }

  await cache.put(SHELL, response);
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all([
      saveShell(cache),
      cache.addAll(PUBLIC_FILES),
    ]);
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(
      names
        .filter((name) => name.startsWith(PREFIX) && name !== CACHE)
        .map((name) => caches.delete(name)),
    );
    await self.clients.claim();
  })());
});

async function publicAsset(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request.url);
  if (cached) return cached;

  const response = await fetch(publicRequest(request.url));
  if (response.ok && !response.redirected && response.type === "basic") {
    await cache.put(request.url, response.clone());
  }
  return response;
}

self.addEventListener("message", (event) => {
  if (event.data?.type !== "WARM_STATIC" || !Array.isArray(event.data.urls)) return;

  event.waitUntil((async () => {
    const assets = [];
    for (const value of event.data.urls.slice(0, 120)) {
      if (typeof value !== "string") continue;
      try {
        const url = new URL(value);
        if (isBuildAsset(url)) assets.push(publicAsset(new Request(url.href)));
      } catch {
        // Ignore malformed resource entries.
      }
    }
    await Promise.allSettled(assets);
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate" && url.pathname === "/") {
    event.respondWith((async () => {
      try {
        return await fetch(request);
      } catch {
        const cache = await caches.open(CACHE);
        const shell = await cache.match(SHELL);
        return shell ?? new Response("Reconnect to finish loading Command Center.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      }
    })());
    return;
  }

  if (isBuildAsset(url) || PUBLIC_FILES.includes(url.pathname)) {
    event.respondWith(publicAsset(request));
  }
});