import fs from "node:fs";
import path from "node:path";
import type { ProjectSummary, RenderJobRecord } from "../src/types/blueprint";
import { buildSeedDatabase } from "./sampleData";

interface DbShape {
  projects: ProjectSummary[];
  jobs: RenderJobRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), ".data");
const DB_PATH = path.join(DATA_DIR, "veloxcut_db.json");

function ensureDbDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export class VeloxStore {
  private data: DbShape;

  constructor() {
    this.data = this.load();
  }

  private load(): DbShape {
    try {
      if (fs.existsSync(DB_PATH)) {
        const raw = fs.readFileSync(DB_PATH, "utf-8");
        const parsed = JSON.parse(raw) as DbShape;
        if (Array.isArray(parsed.projects) && Array.isArray(parsed.jobs) && parsed.projects.length > 0) {
          return parsed;
        }
      }
    } catch {
      // Fallback to clean seed if file unreadable
    }
    const seed = buildSeedDatabase();
    this.persist(seed);
    return seed;
  }

  private persist(next: DbShape): void {
    try {
      ensureDbDir();
      const tmp = `${DB_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(next, null, 2), "utf-8");
      fs.renameSync(tmp, DB_PATH);
    } catch {
      // Ignore write failures in read-only sandboxes
    }
  }

  listProjects(): ProjectSummary[] {
    return this.data.projects;
  }

  getProject(id: string): ProjectSummary | undefined {
    return this.data.projects.find((p) => p.id === id);
  }

  saveProject(project: ProjectSummary): ProjectSummary {
    const idx = this.data.projects.findIndex((p) => p.id === project.id);
    if (idx >= 0) {
      this.data.projects[idx] = project;
    } else {
      this.data.projects.unshift(project);
    }
    this.persist(this.data);
    return project;
  }

  deleteProject(id: string): boolean {
    const before = this.data.projects.length;
    this.data.projects = this.data.projects.filter((p) => p.id !== id);
    this.data.jobs = this.data.jobs.filter((j) => j.projectId !== id);
    const changed = this.data.projects.length !== before;
    if (changed) this.persist(this.data);
    return changed;
  }

  listJobs(): RenderJobRecord[] {
    return this.data.jobs;
  }

  getJob(id: string): RenderJobRecord | undefined {
    return this.data.jobs.find((j) => j.id === id);
  }

  saveJob(job: RenderJobRecord): RenderJobRecord {
    const idx = this.data.jobs.findIndex((j) => j.id === job.id);
    if (idx >= 0) {
      this.data.jobs[idx] = job;
    } else {
      this.data.jobs.unshift(job);
    }
    this.persist(this.data);
    return job;
  }
}

export const store = new VeloxStore();
