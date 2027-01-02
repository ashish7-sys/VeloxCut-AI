import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import type {
  AgencyPassLog,
  AspectRatio,
  AskAiEntry,
  EditStyle,
  LearningLesson,
  PreflightMissingItem,
} from "../types/blueprint";
import { db, handleFirestoreError, OperationType } from "./firebase";

export interface UserProfileDoc {
  uid: string;
  email?: string;
  displayName?: string;
  photoURL?: string;
  preferredAspectRatio: AspectRatio;
  byokVerified: boolean;
  byokProvider?: string;
  byokFingerprint?: string;
  byokGroqVerified?: boolean;
  byokOpenRouterVerified?: boolean;
  encryptedVaultBlob?: string;
  byokVerifiedAt?: string;
}

export async function ensureUserProfile(profile: {
  uid: string;
  email?: string | null;
  displayName?: string | null;
  photoURL?: string | null;
}): Promise<UserProfileDoc | null> {
  const path = `users/${profile.uid}`;
  try {
    const ref = doc(db, "users", profile.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfileDoc;
    }
    const payload: Record<string, unknown> = {
      uid: profile.uid,
      preferredAspectRatio: "9:16",
      byokVerified: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (profile.email) payload.email = profile.email;
    if (profile.displayName) payload.displayName = profile.displayName.slice(0, 120);
    if (profile.photoURL) payload.photoURL = profile.photoURL.slice(0, 1024);

    await setDoc(ref, payload);
    return {
      uid: profile.uid,
      email: profile.email ?? undefined,
      displayName: profile.displayName ?? undefined,
      photoURL: profile.photoURL ?? undefined,
      preferredAspectRatio: "9:16",
      byokVerified: false,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserByokMetadata(
  uid: string,
  meta: {
    byokVerified: boolean;
    byokProvider?: string;
    byokFingerprint?: string;
    byokGroqVerified?: boolean;
    byokOpenRouterVerified?: boolean;
    encryptedVaultBlob?: string;
  },
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, "users", uid);
    const payload: Record<string, unknown> = {
      byokVerified: meta.byokVerified,
      updatedAt: serverTimestamp(),
    };
    if (meta.byokProvider) payload.byokProvider = meta.byokProvider;
    if (meta.byokFingerprint) payload.byokFingerprint = meta.byokFingerprint;
    if (typeof meta.byokGroqVerified === "boolean") payload.byokGroqVerified = meta.byokGroqVerified;
    if (typeof meta.byokOpenRouterVerified === "boolean") {
      payload.byokOpenRouterVerified = meta.byokOpenRouterVerified;
    }
    if (meta.encryptedVaultBlob) payload.encryptedVaultBlob = meta.encryptedVaultBlob.slice(0, 16000);
    if (meta.byokVerified) payload.byokVerifiedAt = new Date().toISOString();

    await updateDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function saveProjectToFirestore(params: {
  projectId: string;
  ownerId: string;
  title: string;
  editStyle: EditStyle;
  aspectRatio: AspectRatio;
  canvasWidth: number;
  canvasHeight: number;
  fps: 30 | 60;
  userPrompt: string;
  maxTimeBudgetSec: number;
  mediaFileKeys: string[];
  referenceVideoKey?: string;
  finalMp4S3Key?: string;
  status: "preflight" | "queued" | "running" | "completed" | "failed" | "paused_budget";
  currentStage?: string;
  progressPct?: number;
  qaScore?: number;
  bpm?: number;
  durationMs?: number;
  latestVersion?: number;
  posterUrl?: string;
  rawCleanupAfter?: string;
}): Promise<void> {
  const path = `projects/${params.projectId}`;
  try {
    const safeId = params.projectId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
    const ref = doc(db, "projects", safeId);
    const payload: Record<string, unknown> = {
      ownerId: params.ownerId,
      title: params.title.slice(0, 140),
      editStyle: params.editStyle,
      aspectRatio: params.aspectRatio,
      canvasWidth: params.canvasWidth,
      canvasHeight: params.canvasHeight,
      fps: params.fps,
      userPrompt: params.userPrompt.slice(0, 2000),
      maxTimeBudgetSec: Math.min(21600, Math.max(600, params.maxTimeBudgetSec)),
      mediaFileKeys: params.mediaFileKeys.slice(0, 20),
      status: params.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.referenceVideoKey) payload.referenceVideoKey = params.referenceVideoKey.slice(0, 512);
    if (params.finalMp4S3Key) payload.finalMp4S3Key = params.finalMp4S3Key.slice(0, 512);
    if (params.currentStage) payload.currentStage = params.currentStage.slice(0, 80);
    if (typeof params.progressPct === "number") payload.progressPct = Math.round(params.progressPct);
    if (typeof params.qaScore === "number") payload.qaScore = Math.round(params.qaScore);
    if (typeof params.bpm === "number") payload.bpm = params.bpm;
    if (typeof params.durationMs === "number") payload.durationMs = params.durationMs;
    if (typeof params.latestVersion === "number") payload.latestVersion = params.latestVersion;
    if (params.posterUrl) payload.posterUrl = params.posterUrl.slice(0, 1024);
    if (params.rawCleanupAfter) payload.rawCleanupAfter = params.rawCleanupAfter;

    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function savePreflightToFirestore(params: {
  projectId: string;
  ownerId: string;
  status: "pending" | "resolved" | "skipped";
  missingItems: PreflightMissingItem[];
  askAiLog: AskAiEntry[];
}): Promise<void> {
  const safeId = params.projectId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
  const path = `preflight_checks/${safeId}`;
  try {
    await setDoc(doc(db, "preflight_checks", safeId), {
      ownerId: params.ownerId,
      projectId: safeId,
      status: params.status,
      missingItems: params.missingItems.slice(0, 25),
      askAiLog: params.askAiLog.slice(0, 30).map((a) => ({
        question: a.question.slice(0, 500),
        guidance: a.guidance.slice(0, 500),
        externalSearchPrompt: a.externalSearchPrompt.slice(0, 500),
        createdAt: a.createdAt,
      })),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveAgencyLogsToFirestore(
  projectId: string,
  ownerId: string,
  logs: AgencyPassLog[],
): Promise<void> {
  const safeProject = projectId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
  for (const log of logs.slice(0, 12)) {
    const safePass = log.id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
    const path = `qa_logs/${safeProject}/passes/${safePass}`;
    try {
      await setDoc(doc(db, "qa_logs", safeProject, "passes", safePass), {
        ownerId,
        projectId: safeProject,
        passNumber: Math.max(1, Math.min(50, log.passNumber)),
        checkpoint: log.checkpoint,
        agentRole: log.agentRole,
        modelUsed: log.modelUsed.slice(0, 120),
        verdict: log.verdict,
        score: Math.round(Math.max(0, Math.min(100, log.score))),
        summary: log.summary.slice(0, 2000),
        fixTickets: log.fixTickets.slice(0, 20),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }
}

export async function submitReviewAndLessonsToFirestore(params: {
  ownerId: string;
  projectId: string;
  rating: number;
  tags: string[];
  comment: string;
  lessons: Array<{ category: string; rule: string; priority: number }>;
}): Promise<LearningLesson[]> {
  const reviewPath = "user_reviews";
  try {
    await addDoc(collection(db, "user_reviews"), {
      ownerId: params.ownerId,
      projectId: params.projectId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128),
      rating: Math.max(1, Math.min(5, Math.round(params.rating))),
      tags: params.tags.slice(0, 12),
      comment: params.comment.slice(0, 1000),
      distilledLessonsCount: Math.min(10, params.lessons.length),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, reviewPath);
  }

  const saved: LearningLesson[] = [];
  const lessonsColPath = `ai_learning_memory/${params.ownerId}/lessons`;
  for (const lesson of params.lessons.slice(0, 3)) {
    try {
      const created = await addDoc(collection(db, "ai_learning_memory", params.ownerId, "lessons"), {
        ownerId: params.ownerId,
        sourceProjectId: params.projectId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128),
        category: lesson.category.slice(0, 60),
        rule: lesson.rule.slice(0, 500),
        priority: Math.max(1, Math.min(5, Math.round(lesson.priority))),
        active: true,
        createdAt: serverTimestamp(),
      });
      saved.push({
        id: created.id,
        category: lesson.category,
        rule: lesson.rule,
        priority: lesson.priority,
        active: true,
        sourceProjectId: params.projectId,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, lessonsColPath);
    }
  }
  return saved;
}

export async function listUserLessons(uid: string): Promise<LearningLesson[]> {
  const path = `ai_learning_memory/${uid}/lessons`;
  try {
    const q = query(
      collection(db, "ai_learning_memory", uid, "lessons"),
      where("ownerId", "==", uid),
      orderBy("priority", "desc"),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        category: String(data.category ?? "General"),
        rule: String(data.rule ?? ""),
        priority: Number(data.priority ?? 3),
        active: Boolean(data.active ?? true),
        sourceProjectId: data.sourceProjectId ? String(data.sourceProjectId) : undefined,
        createdAt: new Date().toISOString(),
      };
    });
  } catch {
    return [];
  }
}

export async function deleteUserLesson(uid: string, lessonId: string): Promise<void> {
  const path = `ai_learning_memory/${uid}/lessons/${lessonId}`;
  try {
    await deleteDoc(doc(db, "ai_learning_memory", uid, "lessons", lessonId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
