const CACHE_NAME = "deungbul-cache-v44";
const APP_SHELL = [
  "./",
  "./index.html",
  "./bible-search.js",
  "./bible-marks.js",
  "./bible-copy.js",
  "./bible-meditation.js",
  "./bible-nav.js",
  "./bible-last-read.js",
  "./booklet-note.js",
  "./calendar-holidays-data.js",
  "./calendar-holidays.js",
  "./calendar-memo.js",
  "./yearly-goals.js",
  "./hundred-thanks.js",
  "./pepnote-sync.js",
  "./pepnote-panel.js",
  "./memo-select.js",
  "./quotes-data.js",
  "./bible-story-videos.js",
  "./tts-speech.js",
  "./recite-test.js",
  "./daily-report.js",
  "./navigator-verses.json",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(()=>{})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// 항상 네트워크에서 최신 파일을 먼저 가져오고, 오프라인일 때만 캐시로 대체
// (배포한 파일을 새로 올렸을 때 사용자가 예전 버전을 계속 보게 되는 문제 방지)
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  const isSameOrigin = url.origin === self.location.origin;

  if (isSameOrigin) {
    e.respondWith(
      fetch(e.request).then((res) => {
        // 실패한 응답(404 등)은 캐시에 넣지 않아요. 성경 JSON은 읽는 순간에만 캐시됩니다.
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(e.request, clone));
        }
        return res;
      }).catch(() => caches.match(e.request).then((cached) => cached || caches.match("./index.html")))
    );
  } else {
    e.respondWith(
      fetch(e.request).catch(() => caches.match(e.request))
    );
  }
});
