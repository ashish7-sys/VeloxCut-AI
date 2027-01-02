/* VeloxCut AI Service Worker — Web Share Target Receiver & Offline Shell Support */
const SHARE_DB_NAME = "VeloxCutShareQueueDB";
const SHARE_DB_VERSION = 1;
const SHARE_STORE = "pending_shares";

function openShareDb() {
  return new Promise((resolve) => {
    const req = indexedDB.open(SHARE_DB_NAME, SHARE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SHARE_STORE)) {
        db.createObjectStore(SHARE_STORE, { keyPath: "id", autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method === "POST" && url.pathname === "/share-target") {
    event.respondWith(
      (async () => {
        try {
          const formData = await event.request.formData();
          const files = formData.getAll("media");
          const db = await openShareDb();
          if (db && files && files.length > 0) {
            await new Promise((resolve) => {
              const tx = db.transaction(SHARE_STORE, "readwrite");
              const store = tx.objectStore(SHARE_STORE);
              for (const item of files) {
                if (item && typeof item === "object" && "arrayBuffer" in item) {
                  store.add({
                    name: item.name || "shared_" + Date.now(),
                    type: item.type || "application/octet-stream",
                    lastModified: item.lastModified || Date.now(),
                    blob: item,
                    receivedAt: Date.now(),
                  });
                }
              }
              tx.oncomplete = () => resolve();
              tx.onerror = () => resolve();
            });
          }
        } catch {
          // Non-blocking fallback
        }
        return Response.redirect("/?shared=1", 303);
      })(),
    );
  }
});
