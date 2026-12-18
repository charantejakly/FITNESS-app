const CACHE = "lean-mode-v18";
const ASSETS = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/icon.svg",
  "/src/style.css",
  "/src/main.js",
  "/src/store.js",
  "/src/food-estimator.js",
  "/src/idb.js",
  "/src/muscle-data.js",
  "/src/anatomy-svg.js",
  "/src/anatomy-3d.js",
  "/src/heatmap.js",
  "/src/recovery.js",
  "/src/calorie-ring.js",
  "/src/navigation.js",
  "/src/habits.js",
  "/src/wakelock.js",
  "/src/sound.js",
  "/src/onerm.js",
  "/src/effort.js",
  "/src/import-csv.js",
  "/src/progression.js",
  "/src/plates.js",
  "/src/warmup.js",
  "/src/landmarks.js",
  "/src/weight-trend.js",
  "/assets/anatomy/front.png",
  "/assets/anatomy/back.png",
  "/assets/models/lean-mode-muscles.glb",
  "/assets/models/human-body-surface.glb",
  "/assets/models/human-skull.glb",
  "/assets/models/muscle-model-map.json",
  "/src/vendor/three/build/three.module.js",
  "/src/vendor/three/controls/OrbitControls.js",
  "/src/vendor/three/loaders/GLTFLoader.js",
  "/src/vendor/three/utils/BufferGeometryUtils.js"
];
const PRECACHE_SET = new Set(ASSETS);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS))
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  let reqUrl;
  try {
    reqUrl = new URL(event.request.url);
  } catch {
    return;
  }

  // Ignore unsupported schemes (e.g. chrome-extension:, data:, blob:) and third-party origins
  if (reqUrl.protocol !== "http:" && reqUrl.protocol !== "https:") return;
  if (reqUrl.origin !== self.location.origin) return;
  if (reqUrl.pathname.startsWith("/tests/") || reqUrl.pathname.startsWith("/scratch/")) return;

  const isPrecachedPath = PRECACHE_SET.has(reqUrl.pathname);
  const cacheKey = isPrecachedPath ? reqUrl.pathname : event.request;

  async function matchAssetInCache() {
    const cache = await caches.open(CACHE);
    let cached = await cache.match(cacheKey);
    if (!cached && isPrecachedPath && reqUrl.search) {
      cached = await cache.match(reqUrl.pathname);
    }
    return cached || null;
  }

  // Network-first strategy: freshest response when online (never caches non-200 errors);
  // falls back to cached asset on HTTP 404/500 or network rejection, and resolves versioned (?v=) keys cleanly
  event.respondWith(
    fetch(event.request)
      .then(async (response) => {
        if (
          response &&
          response.ok &&
          response.status === 200 &&
          (response.type === "basic" || response.type === "default")
        ) {
          const clone = response.clone();
          caches.open(CACHE).then((cache) => cache.put(cacheKey, clone));
          return response;
        }

        const cachedFallback = await matchAssetInCache();
        if (cachedFallback) return cachedFallback;

        return (
          response ||
          new Response("Offline: resource unavailable", {
            status: 503,
            statusText: "Service Unavailable",
            headers: { "Content-Type": "text/plain" }
          })
        );
      })
      .catch(async () => {
        const cachedFallback = await matchAssetInCache();
        if (cachedFallback) return cachedFallback;

        if (event.request.mode === "navigate") {
          const cache = await caches.open(CACHE);
          const shell = (await cache.match("/index.html")) || (await cache.match("/"));
          if (shell) return shell;
        }

        // Never return a misleading 200 or empty script response for missing sub-resources/modules
        return new Response("Offline: resource unavailable", {
          status: 503,
          statusText: "Service Unavailable",
          headers: { "Content-Type": "text/plain" }
        });
      })
  );
});
