// Kapòk — fonctionne sans réseau, et affiche le rappel du matin.
// Changer VERSION à chaque mise à jour.
const VERSION = "kapok-v7-1";
const FILES = [
  "./", "index.html", "manifest.webmanifest",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png", "icons/maskable-512.png",
  "fonts/bricolage-700.woff2", "fonts/bricolage-800.woff2", "fonts/instrument-400.woff2", "fonts/instrument-600.woff2",
  "lib/three.min.js", "brain3d.js", "brain-data.js"
];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(VERSION).then(c => c.put("index.html", copy)); return r; })
      .catch(() => caches.match("index.html")));
    return;
  }
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request)));
});

/* ---------- rappel du matin ---------- */
function readItems() {
  return new Promise(resolve => {
    try {
      const req = indexedDB.open("kapok", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("kv");
      req.onerror = () => resolve([]);
      req.onsuccess = () => {
        try {
          const db = req.result, get = db.transaction("kv", "readonly").objectStore("kv").get("items");
          get.onsuccess = () => { resolve(Array.isArray(get.result) ? get.result : []); db.close(); };
          get.onerror = () => { resolve([]); db.close(); };
        } catch (e) { resolve([]); }
      };
    } catch (e) { resolve([]); }
  });
}
function iso(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
function fmtTime(t) { const p = t.split(":"); return (+p[0]) + "h" + (p[1] === "00" ? "" : p[1]); }

async function morningMessage() {
  const items = await readItems(), today = iso(new Date());
  const todo = items.filter(x => x && x.type === "tache" && !x.done && x.due && x.due <= today);
  const pr = { haute: 0, moyenne: 1, basse: 2 };
  todo.sort((a, b) => (a.due < today) !== (b.due < today) ? (a.due < today ? -1 : 1)
    : (a.time || "99") !== (b.time || "99") ? ((a.time || "99") < (b.time || "99") ? -1 : 1)
    : (pr[a.priority] ?? 1) - (pr[b.priority] ?? 1));
  const late = todo.filter(x => x.due < today).length;
  try { if (self.navigator.setAppBadge) todo.length ? self.navigator.setAppBadge(todo.length) : self.navigator.clearAppBadge(); } catch (e) {}
  if (!todo.length) return { title: "Bonjour ! Rien de prévu aujourd'hui", body: "Dis à Kapòk ce que tu as à faire." };
  const first = todo[0];
  return {
    title: "Aujourd'hui : " + todo.length + " chose" + (todo.length > 1 ? "s" : "") + " à faire" + (late ? ", dont " + late + " en retard" : ""),
    body: "Commence par : " + first.title + (first.time ? " à " + fmtTime(first.time) : "") + (first.lieu ? " · " + first.lieu : "")
  };
}

self.addEventListener("push", e => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch (_) {}
  e.waitUntil((async () => {
    const msg = data.type === "test"
      ? { title: "Le rappel du matin est activé", body: "Chaque matin vers 7h, Kapòk te dira ce que tu as à faire." }
      : await morningMessage();
    return self.registration.showNotification(msg.title, {
      body: msg.body, icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: "kapok-matin", data: { url: "./" }
    });
  })());
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const c of list) if ("focus" in c) return c.focus();
    return clients.openWindow("./");
  }));
});
