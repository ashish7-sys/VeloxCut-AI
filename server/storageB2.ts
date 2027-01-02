import {
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export interface B2ConfigStatus {
  configured: boolean;
  bucket: string | null;
  region: string | null;
  endpointHost: string | null;
  privateBucketMode: true;
  retentionHoursRawClips: 48;
}

/**
 * Extracts AWS/B2 region from endpoint URL (e.g. https://s3.us-east-005.backblazeb2.com -> us-east-005).
 */
export function extractRegionFromEndpoint(endpoint: string): string {
  try {
    const url = new URL(endpoint);
    const b2Match = url.hostname.match(/^s3\.([a-z0-9-]+)\.backblazeb2\.com$/i);
    if (b2Match?.[1]) return b2Match[1];
    const awsMatch = url.hostname.match(/\.([a-z]{2}-[a-z]+-\d+)\./i);
    if (awsMatch?.[1]) return awsMatch[1];
  } catch {
    // Fall back safely
  }
  return "us-east-005";
}

function getB2Env() {
  const endpoint = process.env.S3_ENDPOINT?.trim() || "";
  const bucket = process.env.S3_BUCKET?.trim() || "";
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim() || "";
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim() || "";
  const configured = Boolean(endpoint && bucket && accessKeyId && secretAccessKey);
  return { endpoint, bucket, accessKeyId, secretAccessKey, configured };
}

function createB2Client(): { client: S3Client; bucket: string; region: string } | null {
  const env = getB2Env();
  if (!env.configured) return null;
  const region = extractRegionFromEndpoint(env.endpoint);
  const client = new S3Client({
    endpoint: env.endpoint,
    region,
    forcePathStyle: true,
    credentials: {
      accessKeyId: env.accessKeyId,
      secretAccessKey: env.secretAccessKey,
    },
  });
  return { client, bucket: env.bucket, region };
}

export function getB2Status(): B2ConfigStatus {
  const env = getB2Env();
  let endpointHost: string | null = null;
  if (env.endpoint) {
    try {
      endpointHost = new URL(env.endpoint).hostname;
    } catch {
      endpointHost = null;
    }
  }
  return {
    configured: env.configured,
    bucket: env.bucket || null,
    region: env.endpoint ? extractRegionFromEndpoint(env.endpoint) : null,
    endpointHost,
    privateBucketMode: true,
    retentionHoursRawClips: 48,
  };
}

/**
 * Generates a short-lived S3 presigned PUT URL for direct browser upload into the private Backblaze B2 bucket.
 * Never constructs public object URLs.
 */
export async function createPresignedUploadUrl(params: {
  ownerId: string;
  projectId: string;
  filename: string;
  contentType: string;
  expiresInSec?: number;
}): Promise<{
  configured: boolean;
  s3Key: string;
  uploadUrl: string | null;
  expiresInSec: number;
}> {
  const safeName = params.filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
  const safeOwner = params.ownerId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
  const safeProject = params.projectId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
  const s3Key = `raw/${safeOwner}/${safeProject}/${Date.now()}_${safeName}`;
  const expiresInSec = Math.min(3600, Math.max(60, params.expiresInSec ?? 900));

  const b2 = createB2Client();
  if (!b2) {
    return { configured: false, s3Key, uploadUrl: null, expiresInSec };
  }

  const command = new PutObjectCommand({
    Bucket: b2.bucket,
    Key: s3Key,
    ContentType: params.contentType || "application/octet-stream",
    Metadata: {
      "veloxcut-kind": "raw-clip",
      "veloxcut-cleanup-hours": "48",
    },
  });
  const uploadUrl = await getSignedUrl(b2.client, command, { expiresIn: expiresInSec });
  return { configured: true, s3Key, uploadUrl, expiresInSec };
}

/**
 * Generates a short-lived S3 presigned GET URL for private playback or MP4 download.
 */
export async function createPresignedDownloadUrl(params: {
  s3Key: string;
  downloadFilename?: string;
  expiresInSec?: number;
}): Promise<{ configured: boolean; signedUrl: string | null; expiresInSec: number }> {
  const expiresInSec = Math.min(3600, Math.max(60, params.expiresInSec ?? 600));
  const b2 = createB2Client();
  if (!b2) {
    return { configured: false, signedUrl: null, expiresInSec };
  }

  const command = new GetObjectCommand({
    Bucket: b2.bucket,
    Key: params.s3Key,
    ResponseContentDisposition: params.downloadFilename
      ? `attachment; filename="${params.downloadFilename.replace(/[^a-zA-Z0-9._-]/g, "_")}"`
      : undefined,
  });
  const signedUrl = await getSignedUrl(b2.client, command, { expiresIn: expiresInSec });
  return { configured: true, signedUrl, expiresInSec };
}

export async function uploadImmutableAssetToB2(params: {
  kind: string;
  filename: string;
  content: Buffer | string;
  contentType: string;
  sha256: string;
}): Promise<{
  configured: boolean;
  s3Key: string;
  uploaded: boolean;
  sizeBytes: number;
  immutable: true;
}> {
  const safeKind = params.kind.replace(/[^a-z0-9-]/gi, "_").toLowerCase().slice(0, 32) || "misc";
  const safeName = params.filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "asset.json";
  const shortHash = params.sha256.replace(/[^a-f0-9]/gi, "").slice(0, 12) || String(Date.now());
  const s3Key = `immutable-assets/${safeKind}/${shortHash}_${safeName}`;
  const body = typeof params.content === "string" ? Buffer.from(params.content, "utf-8") : params.content;

  const b2 = createB2Client();
  if (!b2) {
    return {
      configured: false,
      s3Key,
      uploaded: false,
      sizeBytes: body.byteLength,
      immutable: true,
    };
  }

  await b2.client.send(
    new PutObjectCommand({
      Bucket: b2.bucket,
      Key: s3Key,
      Body: body,
      ContentType: params.contentType || "application/octet-stream",
      Metadata: {
        "veloxcut-immutable": "true",
        "veloxcut-no-delete": "true",
        "veloxcut-kind": safeKind,
        "veloxcut-sha256": shortHash,
      },
    }),
  );

  return {
    configured: true,
    s3Key,
    uploaded: true,
    sizeBytes: body.byteLength,
    immutable: true,
  };
}

/**
 * 48-Hour Auto-Cleanup hook: deletes only objects under `raw/` older than 48 hours.
 * Final renders (`renders/`), built-in SFX (`sfx-pack/`), LUTs (`luts/`),
 * `catalog/`, and developer `immutable-assets/` are NEVER deleted.
 */
export const IMMUTABLE_B2_PREFIXES = [
  "renders/",
  "sfx-pack/",
  "luts/",
  "catalog/",
  "immutable-assets/",
] as const;

export async function cleanupExpiredRawClips(maxAgeHours = 48): Promise<{
  configured: boolean;
  scanned: number;
  deleted: number;
  protectedPrefixes: string[];
}> {
  const protectedPrefixes = [...IMMUTABLE_B2_PREFIXES];
  const b2 = createB2Client();
  if (!b2) {
    return { configured: false, scanned: 0, deleted: 0, protectedPrefixes };
  }

  const cutoffMs = Date.now() - maxAgeHours * 60 * 60 * 1000;
  const listed = await b2.client.send(
    new ListObjectsV2Command({
      Bucket: b2.bucket,
      Prefix: "raw/",
      MaxKeys: 500,
    }),
  );

  const contents = listed.Contents ?? [];
  const toDelete = contents
    .filter((obj) => {
      if (!obj.Key || !obj.Key.startsWith("raw/")) return false;
      if (protectedPrefixes.some((p) => obj.Key!.startsWith(p))) return false;
      return obj.LastModified ? obj.LastModified.getTime() < cutoffMs : false;
    })
    .map((obj) => ({ Key: obj.Key! }));

  if (toDelete.length > 0) {
    await b2.client.send(
      new DeleteObjectsCommand({
        Bucket: b2.bucket,
        Delete: { Objects: toDelete, Quiet: true },
      }),
    );
  }

  return {
    configured: true,
    scanned: contents.length,
    deleted: toDelete.length,
    protectedPrefixes,
  };
}
