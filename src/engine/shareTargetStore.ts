/**
 * VeloxCut AI — OS Share Target IndexedDB Queue (`VeloxCutShareQueueDB`)
 * Receives files shared from Android/PWA Share Sheet (`POST /share-target` via sw.js,
 * or Capacitor sendIntent payloads) and loads them directly onto the timeline.
 */

export const SHARE_QUEUE_DB_NAME = "VeloxCutShareQueueDB";
export const SHARE_QUEUE_DB_VERSION = 1;
export const SHARE_QUEUE_STORE = "pending_shares";

export interface QueuedShareFileRecord {
  id?: number;
  name: string;
  type: string;
  lastModified: number;
  blob: Blob;
  receivedAt: number;
}

function openShareQueueDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined" || !indexedDB) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(SHARE_QUEUE_DB_NAME, SHARE_QUEUE_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SHARE_QUEUE_STORE)) {
          db.createObjectStore(SHARE_QUEUE_STORE, { keyPath: "id", autoIncrement: true });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function enqueueSharedFiles(files: File[]): Promise<number> {
  const db = await openShareQueueDb();
  if (!db || files.length === 0) return 0;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(SHARE_QUEUE_STORE, "readwrite");
      const store = tx.objectStore(SHARE_QUEUE_STORE);
      for (const f of files) {
        store.add({
          name: f.name || `shared_${Date.now()}`,
          type: f.type || "application/octet-stream",
          lastModified: f.lastModified || Date.now(),
          blob: f,
          receivedAt: Date.now(),
        } satisfies QueuedShareFileRecord);
      }
      tx.oncomplete = () => resolve(files.length);
      tx.onerror = () => resolve(0);
    } catch {
      resolve(0);
    }
  });
}

export async function consumePendingSharedFiles(): Promise<File[]> {
  const files: File[] = [];

  // 1. Check Capacitor/native global share queue if injected by Android wrapper
  const w = typeof window !== "undefined" ? (window as unknown as { __veloxShareFiles?: File[] }) : null;
  if (w && Array.isArray(w.__veloxShareFiles) && w.__veloxShareFiles.length > 0) {
    files.push(...w.__veloxShareFiles);
    w.__veloxShareFiles = [];
  }

  // 2. Drain IndexedDB share target store (populated by /public/sw.js POST /share-target)
  const db = await openShareQueueDb();
  if (db) {
    const records = await new Promise<QueuedShareFileRecord[]>((resolve) => {
      try {
        const tx = db.transaction(SHARE_QUEUE_STORE, "readwrite");
        const store = tx.objectStore(SHARE_QUEUE_STORE);
        const getReq = store.getAll();
        getReq.onsuccess = () => {
          const rows = (getReq.result as QueuedShareFileRecord[]) || [];
          if (rows.length > 0) store.clear();
          resolve(rows);
        };
        getReq.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });

    for (const rec of records) {
      if (rec?.blob) {
        try {
          files.push(
            new File([rec.blob], rec.name || `shared_${Date.now()}`, {
              type: rec.type || rec.blob.type || "application/octet-stream",
              lastModified: rec.lastModified || Date.now(),
            }),
          );
        } catch {
          // Ignore malformed blob entry
        }
      }
    }
  }

  return files;
}
