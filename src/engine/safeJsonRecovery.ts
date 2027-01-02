/**
 * VeloxCut AI — Central Safe JSON Parser, HTML-Response Detector & Recovery Utility
 * Shared cleanly across browser client (`src/`) and Node server (`server/`).
 * Never lets HTML payloads ("<html><head>..." / "<!DOCTYPE ...>"), markdown fences,
 * trailing commas, unescaped GLSL newlines, or truncated brackets crash sync or AI calls.
 */

export const GEMINI_FALLBACK_MODELS = [
  "gemini-helium",
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash",
] as const;

export interface SafeJsonContext {
  sourceName?: string;
  sourceUrl?: string;
  filename?: string;
  section?: string;
  allowDerivedAsset?: boolean;
}

export interface SafeJsonResult<T = unknown> {
  ok: boolean;
  data: T | null;
  recovered: boolean;
  isHtml: boolean;
  isDriveFolderRestricted?: boolean;
  warning?: string;
  rawSnippet?: string;
}

export function isHtmlPayload(raw: string, contentType?: string | null): boolean {
  if (contentType && contentType.toLowerCase().includes("text/html")) return true;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return (
    /^\s*<!doctype\b/i.test(trimmed) ||
    /^\s*<html\b/i.test(trimmed) ||
    /^\s*<(head|body|script|meta|title)\b/i.test(trimmed)
  );
}

export function isGoogleDriveFolderUrl(url?: string): boolean {
  if (!url) return false;
  return /drive\.google\.com\/drive\/(u\/\d+\/)?folders\//i.test(url);
}

export function extractGoogleDriveFolderId(url: string): string | null {
  const m = url.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  return m?.[1] ?? null;
}

/**
 * Extracts publicly listed Google Drive file IDs & probable filenames from a Drive folder HTML page.
 * Returns empty array if Drive blocks unauthenticated listing or requires login.
 */
export function extractGoogleDriveFileIdsFromHtml(html: string): Array<{
  fileId: string;
  downloadUrl: string;
  filename?: string;
}> {
  const found = new Map<string, { fileId: string; downloadUrl: string; filename?: string }>();
  if (!html) return [];

  // Pattern 1: /file/d/<ID>/view links
  const fileLinkRe = /\/file\/d\/([a-zA-Z0-9_-]{18,64})/g;
  let m: RegExpExecArray | null;
  while ((m = fileLinkRe.exec(html)) !== null) {
    const id = m[1];
    if (!found.has(id)) {
      found.set(id, {
        fileId: id,
        downloadUrl: `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`,
      });
    }
  }

  // Pattern 2: Drive embedded entry tuple with file ID + asset filename
  const entryRe =
    /\["([a-zA-Z0-9_-]{22,48})"(?:,null)*,"([^"]{1,140}\.(?:glsl|frag|vert|cube|3dl|json|wav|mp3|ogg|m4a|png|webp|svg|ttf|otf|woff2?))"/gi;
  while ((m = entryRe.exec(html)) !== null) {
    const id = m[1];
    const filename = m[2];
    found.set(id, {
      fileId: id,
      filename,
      downloadUrl: `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`,
    });
  }

  // Pattern 3: data-id="<ID>"
  const dataIdRe = /data-id="([a-zA-Z0-9_-]{22,48})"/g;
  while ((m = dataIdRe.exec(html)) !== null) {
    const id = m[1];
    if (!found.has(id)) {
      found.set(id, {
        fileId: id,
        downloadUrl: `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`,
      });
    }
  }

  return Array.from(found.values());
}

function stripBomAndMarkdownFences(raw: string): string {
  let s = raw.replace(/^\uFEFF/, "").trim();
  // Strip ```json ... ``` or ``` ... ```
  const fenceMatch = s.match(/```(?:json|javascript|js)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    s = fenceMatch[1].trim();
  } else {
    s = s.replace(/^```(?:json|javascript|js)?\s*/i, "").replace(/```$/i, "").trim();
  }
  return s;
}

function extractBalancedJsonSlice(raw: string): string {
  const firstObj = raw.indexOf("{");
  const firstArr = raw.indexOf("[");
  if (firstObj === -1 && firstArr === -1) return raw;
  const start =
    firstObj === -1
      ? firstArr
      : firstArr === -1
        ? firstObj
        : Math.min(firstObj, firstArr);
  const openChar = raw[start];
  const closeChar = openChar === "{" ? "}" : "]";
  const lastClose = raw.lastIndexOf(closeChar);
  if (lastClose > start) {
    return raw.slice(start, lastClose + 1);
  }
  return raw.slice(start);
}

/**
 * Escapes literal raw newlines/carriage returns/tabs inside double-quoted JSON strings
 * (common when GLSL shaders or prompt strings appear unescaped in LLM JSON output).
 */
function sanitizeStringNewlinesAndTrailingCommas(input: string): string {
  let out = "";
  let inString = false;
  let escaped = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        out += ch;
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = false;
        out += ch;
        continue;
      }
      if (ch === "\n") {
        out += "\\n";
        continue;
      }
      if (ch === "\r") {
        out += "\\r";
        continue;
      }
      if (ch === "\t") {
        out += "\\t";
        continue;
      }
      out += ch;
    } else {
      if (ch === '"') {
        inString = true;
      }
      out += ch;
    }
  }

  // Remove trailing commas before } or ]
  out = out.replace(/,\s*([}\]])/g, "$1");
  return out;
}

function balanceTruncatedJsonBrackets(input: string): string {
  const stack: string[] = [];
  let inString = false;
  let escaped = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === "{") {
      stack.push("}");
    } else if (ch === "[") {
      stack.push("]");
    } else if (ch === "}" || ch === "]") {
      if (stack.length > 0 && stack[stack.length - 1] === ch) {
        stack.pop();
      }
    }
  }

  let fixed = input.trim().replace(/,\s*$/, "");
  if (inString) fixed += '"';
  while (stack.length > 0) {
    fixed += stack.pop();
  }
  return fixed;
}

function deriveAssetKindFromSectionOrFile(
  filename?: string,
  section?: string,
): "effect" | "transition" | "filter" | "text-style" | "text-animation" | "clip-animation" | "lut" | "sfx" | "speed-curve" | "overlay" {
  const sec = (section || "").toLowerCase();
  const fn = (filename || "").toLowerCase();
  if (sec.includes("transition")) return "transition";
  if (sec.includes("filter") || sec.includes("lut") || /\.(cube|3dl)$/.test(fn)) return fn.endsWith(".cube") || fn.endsWith(".3dl") ? "lut" : "filter";
  if (sec.includes("text_style")) return "text-style";
  if (sec.includes("text_anim")) return "text-animation";
  if (sec.includes("clip_anim")) return "clip-animation";
  if (sec.includes("speed")) return "speed-curve";
  if (sec.includes("sfx") || sec.includes("audio") || /\.(wav|mp3|ogg|m4a)$/.test(fn)) return "sfx";
  if (sec.includes("mask") || sec.includes("overlay")) return "overlay";
  return "effect";
}

function deriveCanonicalAssetObject(raw: string, context?: SafeJsonContext): Record<string, unknown> {
  const cleanName = (context?.filename || context?.sourceName || "recovered_asset")
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .trim();
  const prettyName = cleanName
    ? cleanName.replace(/\b\w/g, (c) => c.toUpperCase())
    : "Recovered Asset";
  const kind = deriveAssetKindFromSectionOrFile(context?.filename, context?.section);

  const hasGlsl = /\b(void\s+main|gl_FragColor|uniform\s+float|vec[234])\b/.test(raw);
  return {
    id: `recovered_${prettyName.toLowerCase().replace(/[^a-z0-9]+/g, "_")}_${Date.now().toString(36)}`,
    name: prettyName,
    kind,
    category: context?.section || kind,
    recovered: true,
    ...(hasGlsl ? { fragmentShader: raw.slice(0, 12000) } : {}),
  };
}

/**
 * Safely parses raw text (or Response-like text) into JSON without ever crashing on HTML,
 * truncated LLM responses, unescaped shader newlines, or trailing commas.
 */
export function safeParseOrRecoverJson<T = unknown>(
  rawInput: unknown,
  context?: SafeJsonContext,
): SafeJsonResult<T> {
  if (rawInput !== null && typeof rawInput === "object" && !(rawInput instanceof Error)) {
    return { ok: true, data: rawInput as T, recovered: false, isHtml: false };
  }

  const raw = typeof rawInput === "string" ? rawInput : String(rawInput ?? "");
  const trimmed = raw.trim();
  const rawSnippet = trimmed.slice(0, 180);

  if (!trimmed) {
    if (context?.allowDerivedAsset) {
      return {
        ok: true,
        data: deriveCanonicalAssetObject("", context) as T,
        recovered: true,
        isHtml: false,
        warning: "Empty payload — derived fallback asset metadata",
        rawSnippet,
      };
    }
    return {
      ok: false,
      data: null,
      recovered: false,
      isHtml: false,
      warning: "Empty response payload",
      rawSnippet,
    };
  }

  // 1. HTML protection (never pass HTML into JSON.parse!)
  if (isHtmlPayload(trimmed)) {
    const isDriveFolder = isGoogleDriveFolderUrl(context?.sourceUrl);
    if (isDriveFolder) {
      const files = extractGoogleDriveFileIdsFromHtml(trimmed);
      if (files.length > 0) {
        return {
          ok: true,
          data: { driveFiles: files, recovered: true } as unknown as T,
          recovered: true,
          isHtml: true,
          warning: `Extracted ${files.length} public Drive file link(s) from folder HTML`,
          rawSnippet,
        };
      }
      return {
        ok: false,
        data: null,
        recovered: false,
        isHtml: true,
        isDriveFolderRestricted: true,
        warning: "Folder listing restricted — use ZIP import or direct file links",
        rawSnippet,
      };
    }

    if (context?.allowDerivedAsset) {
      return {
        ok: false,
        data: null,
        recovered: false,
        isHtml: true,
        warning: `${context?.sourceName || "Endpoint"} returned HTML error/login page instead of JSON`,
        rawSnippet,
      };
    }

    return {
      ok: false,
      data: null,
      recovered: false,
      isHtml: true,
      warning: `${context?.sourceName || "Server"} returned HTML instead of JSON`,
      rawSnippet,
    };
  }

  // 2. Direct JSON fast path
  try {
    return { ok: true, data: JSON.parse(trimmed) as T, recovered: false, isHtml: false };
  } catch {
    // Continue to repair pipeline
  }

  // 3. Multi-pass repair pipeline
  const stripped = stripBomAndMarkdownFences(trimmed);
  const sliced = extractBalancedJsonSlice(stripped);
  const candidates = [
    stripped,
    sliced,
    sanitizeStringNewlinesAndTrailingCommas(sliced),
    balanceTruncatedJsonBrackets(sanitizeStringNewlinesAndTrailingCommas(sliced)),
  ];

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as T;
      return {
        ok: true,
        data: parsed,
        recovered: true,
        isHtml: false,
        warning: `Auto-repaired malformed JSON (${context?.sourceName || "payload"})`,
        rawSnippet,
      };
    } catch {
      // Try next repair pass
    }
  }

  // 4. Canonical asset derivation fallback (never breaks batch sync for shader/text/LUT files)
  if (context?.allowDerivedAsset) {
    return {
      ok: true,
      data: deriveCanonicalAssetObject(trimmed, context) as T,
      recovered: true,
      isHtml: false,
      warning: `Derived canonical asset metadata for ${context.filename || "asset"}`,
      rawSnippet,
    };
  }

  return {
    ok: false,
    data: null,
    recovered: false,
    isHtml: false,
    warning: `Invalid JSON from ${context?.sourceName || "response"}`,
    rawSnippet,
  };
}

export interface FetchJsonWithRecoveryOptions {
  retries?: number;
  baseBackoffMs?: number;
  context?: SafeJsonContext;
}

/**
 * Fetches a URL reading `await res.text()` first (NEVER raw `res.json()`),
 * recovers malformed JSON cleanly, and retries transient HTTP/HTML error pages (403/404/429/502/503).
 */
export async function fetchJsonWithRecovery<T = unknown>(
  url: string,
  init?: RequestInit,
  opts?: FetchJsonWithRecoveryOptions,
): Promise<{
  status: number;
  ok: boolean;
  parsed: SafeJsonResult<T>;
  text: string;
}> {
  const maxRetries = opts?.retries ?? 2;
  const baseBackoffMs = opts?.baseBackoffMs ?? 320;
  let lastStatus = 0;
  let lastText = "";
  let lastParsed: SafeJsonResult<T> = {
    ok: false,
    data: null,
    recovered: false,
    isHtml: false,
    warning: "Network request did not complete",
  };

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, init);
      lastStatus = res.status;
      const contentType = res.headers?.get?.("content-type") ?? null;
      lastText = await res.text();
      const html = isHtmlPayload(lastText, contentType);
      lastParsed = safeParseOrRecoverJson<T>(lastText, {
        ...opts?.context,
        sourceUrl: opts?.context?.sourceUrl || url,
      });

      const isTransientStatus =
        res.status === 403 ||
        res.status === 404 ||
        res.status === 429 ||
        res.status === 502 ||
        res.status === 503 ||
        html;

      if (res.ok && lastParsed.ok) {
        return { status: res.status, ok: true, parsed: lastParsed, text: lastText };
      }

      // If non-ok HTTP and has valid JSON error payload, no need to keep retrying non-transient 400
      if (!isTransientStatus || attempt === maxRetries) {
        return {
          status: res.status,
          ok: res.ok && lastParsed.ok,
          parsed: lastParsed,
          text: lastText,
        };
      }
    } catch (err) {
      lastParsed = {
        ok: false,
        data: null,
        recovered: false,
        isHtml: false,
        warning: err instanceof Error ? err.message : "Fetch failed",
      };
      if (attempt === maxRetries) {
        return { status: lastStatus, ok: false, parsed: lastParsed, text: lastText };
      }
    }

    await new Promise((r) => setTimeout(r, baseBackoffMs * Math.pow(2, attempt)));
  }

  return { status: lastStatus, ok: false, parsed: lastParsed, text: lastText };
}
