/**
 * Client-side AES-GCM 256-bit encrypted BYOK vault helper.
 * Stores user-provided API keys (Gemini primary + optional Groq/OpenRouter secondary)
 * encrypted in browser storage and exposes only masked fingerprints and encrypted blobs
 * for Firestore metadata synchronization — never plaintext keys.
 */

export interface ByokVaultKeys {
  geminiKey: string;
  groqKey?: string;
  openRouterKey?: string;
  geminiFingerprint?: string;
  geminiModelVerified?: string;
  groqVerified?: boolean;
  openRouterVerified?: boolean;
  verifiedAt?: string;
}

const VAULT_PREFIX = "veloxcut_byok_v2_";
const SALT_KEY = "veloxcut_byok_salt_v2";

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function getOrCreateSalt(): Uint8Array {
  const existing = localStorage.getItem(SALT_KEY);
  if (existing) return base64ToBytes(existing);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  localStorage.setItem(SALT_KEY, bytesToBase64(salt));
  return salt;
}

async function deriveAesKey(uid: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const material = await crypto.subtle.importKey(
    "raw",
    enc.encode(`veloxcut::${uid}::byok-vault`),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  const salt = getOrCreateSalt();
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt.buffer as ArrayBuffer, iterations: 100_000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export function maskApiKey(key: string): string {
  const clean = key.trim();
  if (clean.length <= 8) return "••••";
  return `${clean.slice(0, 4)}…${clean.slice(-4)}`;
}

export async function saveByokVault(uid: string, keys: ByokVaultKeys): Promise<string> {
  const aesKey = await deriveAesKey(uid);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const payload = new TextEncoder().encode(JSON.stringify(keys));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
    aesKey,
    payload,
  );
  const blob = JSON.stringify({
    v: 2,
    iv: bytesToBase64(iv),
    data: bytesToBase64(new Uint8Array(cipher)),
  });
  localStorage.setItem(`${VAULT_PREFIX}${uid}`, blob);
  return blob;
}

export async function loadByokVault(uid: string): Promise<ByokVaultKeys | null> {
  try {
    const raw = localStorage.getItem(`${VAULT_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { iv: string; data: string };
    const aesKey = await deriveAesKey(uid);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(parsed.iv).buffer as ArrayBuffer },
      aesKey,
      base64ToBytes(parsed.data).buffer as ArrayBuffer,
    );
    return JSON.parse(new TextDecoder().decode(plain)) as ByokVaultKeys;
  } catch {
    return null;
  }
}

export function clearByokVault(uid: string): void {
  localStorage.removeItem(`${VAULT_PREFIX}${uid}`);
}
