// Service worker : l'app fonctionne hors ligne et peut afficher des notifications.
const CACHE = "nutrition-v4";
const FICHIERS = [
  "./", "index.html", "style.css", "app.js", "aliments.js", "manifest.webmanifest",
  "icons/icone-192.png", "icons/icone-512.png", "icons/icone-maskable-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((cles) => Promise.all(cles.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Fichiers de l'app : réponse depuis le cache, mise à jour en arrière-plan.
// Les appels à l'IA (autre domaine) ne passent pas par le cache.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (c) => {
      const enCache = await c.match(e.request, { ignoreSearch: true });
      const reseau = fetch(e.request)
        .then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; })
        .catch(() => enCache);
      return enCache || reseau;
    })
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((liste) => {
      const ouverte = liste.find((c) => "focus" in c);
      return ouverte ? ouverte.focus() : self.clients.openWindow("./");
    })
  );
});
