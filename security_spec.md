# Security Specification — VeloxCut AI v2 Firestore Rules

## Phase 0: Global Data Invariants
1. **Default-Deny Architecture**: Catch-all `match /{document=**} { allow read, write: if false; }` at the bottom of `rules_version = '2'`.
2. **No Plaintext API Keys**: User API keys (Gemini, Groq, OpenRouter) are never stored in plaintext in Firestore. Only `byokVerified`, masked `byokFingerprint`, and optional AES-GCM client-encrypted metadata blob (`encryptedVaultBlob`) are allowed.
3. **No Base64 Media Blobs**: Firestore documents store S3 object keys (`mediaFileKeys`, `finalMp4S3Key`, `referenceVideoKey`) with strict length caps and count caps (max 20 media items).
4. **Strict Ownership Isolation**: Every user-scoped collection checks `request.auth != null && request.auth.uid == resource.data.ownerId` (or path param `uid`).
5. **Immutable Ownership & Timestamps**: `ownerId`/`uid` and `createdAt` cannot be altered after creation. `createdAt` and `updatedAt` are checked against `request.time`.
6. **Read-Only Global Catalog**: `effects_catalog/{effectId}` is readable by any authenticated user (`isSignedIn()`) and never writable by clients.
7. **ID & Payload Bounds**: Every string, array, and number is bounded in length/size/range; all writes validate `keys().hasOnly(...)` / `hasAll(...)` and `diff().affectedKeys().hasOnly(...)` on updates.

## Collection Access Matrix
- `users/{uid}`: Owner read/create/update/delete (`isOwner(uid)`). Cannot escalate privileges or overwrite `uid`/`createdAt`.
- `projects/{projectId}`: Owner read (list requires `where('ownerId', '==', uid)`), create (`ownerId == auth.uid`), update (action-bounded mutable fields only), delete (`isDocOwner()`).
- `preflight_checks/{projectId}`: Owner read/create/update/delete (`ownerId == auth.uid`).
- `qa_logs/{projectId}/passes/{passId}`: Owner read/create/delete (`ownerId == auth.uid`); logs are append-only (no client update tampering).
- `user_reviews/{reviewId}`: Owner read/create/delete (`ownerId == auth.uid`); rating strictly `1 <= rating <= 5`.
- `ai_learning_memory/{uid}/lessons/{lessonId}`: Owner read/create/update/delete (`isOwner(uid)`).
- `effects_catalog/{effectId}`: Authenticated read (`isSignedIn()`); zero client writes (`allow write: if false`).

## Dirty Dozen Malicious Payloads Tested
1. Unauthenticated read of `/projects/abc` -> **DENY**
2. User B reading/updating/deleting User A's `/users/userA` -> **DENY**
3. User A changing `ownerId` of `/projects/p1` to `userB` on update -> **DENY**
4. Forging `createdAt` in the past or future on create -> **DENY**
5. Submitting `rating: 99` or `rating: 0` in `/user_reviews/r1` -> **DENY**
6. Injecting extra undeclared field `isAdmin: true` into `/users/userA` -> **DENY**
7. Submitting 25 `mediaFileKeys` (>20 limit) on `/projects/p1` -> **DENY**
8. Writing to `/effects_catalog/fake_fx` as a normal user -> **DENY**
9. Updating an append-only `/qa_logs/p1/passes/pass1` record -> **DENY**
10. Using malformed path ID `../other` or 200-char ID -> **DENY**
11. Reading `/ai_learning_memory/userA/lessons/l1` as User B -> **DENY**
12. Accessing undeclared collection `/admin_secrets/key` -> **DENY**
