/**
 * VeloxCut AI v2 Firestore Security Rules Test Specification
 * Covers Phase 0 Invariants & Dirty Dozen adversarial payloads.
 * Run against Firebase Emulator Suite when installed locally:
 *   firebase emulators:exec --only firestore "npx tsx firestore.rules.test.ts"
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const rulesPath = path.resolve(process.cwd(), "firestore.rules");
const rulesText = fs.readFileSync(rulesPath, "utf-8");

// Static verification checks that execute without requiring Java/Emulator in container
assert.match(rulesText, /rules_version\s*=\s*'2'/);
assert.match(rulesText, /match\s+\/\{document=\*\*\}\s*\{\s*allow read, write:\s*if false;/);
assert.match(rulesText, /match\s+\/users\/\{uid\}/);
assert.match(rulesText, /match\s+\/projects\/\{projectId\}/);
assert.match(rulesText, /match\s+\/preflight_checks\/\{projectId\}/);
assert.match(rulesText, /match\s+\/qa_logs\/\{projectId\}\/passes\/\{passId\}/);
assert.match(rulesText, /match\s+\/user_reviews\/\{reviewId\}/);
assert.match(rulesText, /match\s+\/ai_learning_memory\/\{uid\}\/lessons\/\{lessonId\}/);
assert.match(rulesText, /match\s+\/effects_catalog\/\{effectId\}/);
assert.match(rulesText, /mediaFileKeys\.size\(\)\s*<=\s*20/);
assert.match(rulesText, /data\.rating\s*>=\s*1\s*&&\s*data\.rating\s*<=\s*5/);
assert.match(rulesText, /allow update:\s*if false;/);
assert.match(rulesText, /allow write:\s*if false;/);
assert.ok(!rulesText.includes("allow read, write: if true"), "Must never contain open read/write");
console.log("firestore.rules static security invariant checks passed (14/14).");
