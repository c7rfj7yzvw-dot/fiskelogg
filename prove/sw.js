// Fiskelogg PRØVE service worker (scope …/prove/, egne cacher – rører aldri hovedappens cacher): app-skallet caches (cache-first), data hentes nett-først med cache som reserve (frakoblet).
// Kartfliser fra Kartverket lagres i egen cache (cache-først) så kartet virker uten nett der du har vært.
const VERSJON = "20261214164007";
const SKALL = ["./", "index.html", "manifest.webmanifest", "js/BrowserPerformanceMeasurement-5FB5QAPQ.js", "js/app-ZXMZZDUF.js", "js/chunk-2CHJLB3K.js", "js/chunk-5QQ2KUCG.js", "js/chunk-5TBO732O.js", "js/chunk-7EGY4674.js", "js/chunk-7IVNNXJX.js", "js/chunk-CTJTYWFR.js", "js/chunk-DNOQWNOE.js", "js/chunk-FI4JGU65.js", "js/chunk-G7YTVD5Q.js", "js/chunk-GGDFE6AN.js", "js/chunk-JEPWWD7V.js", "js/chunk-KN4GNOZJ.js", "js/chunk-KYOEFSVD.js", "js/chunk-MQU62XSL.js", "js/chunk-R52GOSKK.js", "js/chunk-VAHNBOBS.js", "js/chunk-X4GI5QOH.js", "js/dagbok-RVJHQIM4.js", "js/dist-C5ZUN6FE.js", "js/faner-7QUCYJJR.js", "js/fangstomr-55YQ3H7I.js", "js/fiskekart-4VM5V5FY.js", "js/fiskinfo-AXKTZH2T.js", "js/klar-BRQMHUXC.js", "js/leaflet-src-EQNYAIEK.js", "js/main-VAI5SYPZ.js", "js/meldinger-XUL66ZXW.js", "js/privat-GK6O4NHP.js", "js/turkart-TNCQYQCD.js", "js/vaer-6X74I64Q.js", "js/vaerkart-BAXKLWW5.js", "js/vedlikehold-EPTNK44R.js", "stil-d1f2c3f6.css", "ikoner/apple-touch-icon.png", "ikoner/ikon-180.png", "ikoner/ikon-192.png", "ikoner/ikon-512.png", "ikoner/ikon-maskable-512.png", "ikoner/ikon.svg", "ikoner/logo.svg", "leaflet.css", "../data.json", "../fartoy.json", "../tillatelser.json", "../kvote/indeks.json", "../meldinger.json"];
const CACHE = "fiskeprove-app-" + VERSJON;
const DATA = "fiskeprove-data-v1";
const FLISER = "fiskeprove-fliser-v1";
const MAKS_FLISER = 4000;
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SKALL.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith("fiskeprove-app-") && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});
self.addEventListener("message", (e) => { if (e.data === "skipWaiting") self.skipWaiting(); });
let lagret = 0;
async function trim() {
  const c = await caches.open(FLISER); const k = await c.keys();
  for (let i = 0; i < k.length - MAKS_FLISER; i++) await c.delete(k[i]);
}
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (u.hostname === "cache.kartverket.no") {
    e.respondWith(caches.open(FLISER).then((c) => c.match(u.href).then((r) => r || fetch(u.href, { mode: "cors", credentials: "omit" }).then((n) => {
      if (n.ok) { c.put(u.href, n.clone()); if (++lagret % 200 === 0) trim(); }
      return n;
    })).catch(() => fetch(e.request))));
    return;
  }
  if (u.origin !== location.origin) return;
  const data = u.pathname.endsWith(".json");
  const side = e.request.mode === "navigate";
  if (side) {
    const nokkel = "./";
    // Nett først, men på sjøen med svak dekning skal appen ikke henge: etter 4 s vises lagret versjon (nettet lagres likevel når det kommer).
    const fraCache = () => caches.match(nokkel, { ignoreSearch: true }).then((r) => r || caches.match("index.html"));
    const nett = fetch(e.request.url, { cache: "no-cache", credentials: "same-origin" }).then((r) => {
      if (r.ok) { const k = r.clone(); caches.open(CACHE).then((c) => c.put(nokkel, k)); }
      return r;
    });
    const treg = new Promise((ok) => setTimeout(ok, 4000)).then(fraCache).then((r) => r || nett);
    e.respondWith(Promise.race([nett, treg]).catch(() => fraCache()).then((r) => r || Response.error()));
    e.waitUntil(nett.catch(() => {}));
    return;
  }
  if (data) {
    const nokkel = u.pathname;
    // Oppdater-knappen (?t=) går nett-først. Ellers: vis cache med en gang og hent fersk i bakgrunnen.
    if (u.searchParams.has("t")) {
      e.respondWith(
        fetch(e.request, { cache: "no-store" }).then((r) => {
          if (r.ok) { const k = r.clone(); caches.open(DATA).then((c) => c.put(nokkel, k)); }
          return r;
        }).catch(() => caches.match(nokkel, { ignoreSearch: true }).then((r) => r || caches.match(e.request, { ignoreSearch: true })).then((r) => r || Response.error()))
      );
      return;
    }
    e.respondWith((async () => {
      const c = await caches.open(DATA);
      const cached = await c.match(nokkel, { ignoreSearch: true });
      const nett = fetch(e.request).then((r) => { if (r.ok) c.put(nokkel, r.clone()); return r; });
      if (cached) {
        nett.catch(() => {});
        // merk svaret så appen vet at det er en lagret kopi (da henter den fersk data i bakgrunnen)
        const h = new Headers(cached.headers); h.set("x-fiskelogg-cache", "1");
        return new Response(cached.body, { status: cached.status, statusText: cached.statusText, headers: h });
      }
      return nett.catch(() => Response.error());
    })());
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request).then((n) => {
    if (n.ok) { const k = n.clone(); caches.open(CACHE).then((c) => c.put(e.request, k)); }
    return n;
  })));
});
