// رفيقي — شبكة أولًا حتى تصل التحديثات دائمًا، والكاش للفتح دون اتصال بعد أول تحميل.
const CACHE = "rafiqy-20270101-1";
const SHELL = ["./", "index.html", "app.js?v=20270101-1", "app.css?v=20270101-1", "manifest.webmanifest", "icon.svg", "quran-text-tz6vxe4d.js", "tafsir-muyassar-jmk6sgvz.js", "duaat-catalog-m1qy90my.js"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })),
  );
});
