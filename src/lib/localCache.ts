import { openDB, type DBSchema } from "idb";
import type { ProjectSummary, RenderJobRecord } from "../types/blueprint";

interface VeloxCacheSchema extends DBSchema {
  projects: {
    key: string;
    value: ProjectSummary;
  };
  jobs: {
    key: string;
    value: RenderJobRecord;
  };
}

let dbPromise: ReturnType<typeof openDB<VeloxCacheSchema>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<VeloxCacheSchema>("veloxcut-cache-v1", 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("projects")) {
          db.createObjectStore("projects", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("jobs")) {
          db.createObjectStore("jobs", { keyPath: "id" });
        }
      },
    });
  }
  return dbPromise;
}

export async function cacheProjects(projects: ProjectSummary[]): Promise<void> {
  try {
    const db = await getDb();
    const tx = db.transaction("projects", "readwrite");
    for (const p of projects) {
      await tx.store.put(p);
    }
    await tx.done;
  } catch {
    // IndexedDB unavailable in private sandbox contexts
  }
}

export async function readCachedProjects(): Promise<ProjectSummary[]> {
  try {
    const db = await getDb();
    return await db.getAll("projects");
  } catch {
    return [];
  }
}

export async function cacheJobs(jobs: RenderJobRecord[]): Promise<void> {
  try {
    const db = await getDb();
    const tx = db.transaction("jobs", "readwrite");
    for (const j of jobs) {
      await tx.store.put(j);
    }
    await tx.done;
  } catch {
    // Ignore cache write errors
  }
}
