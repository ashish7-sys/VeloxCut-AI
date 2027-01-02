import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  extractGoogleDriveFileIdsFromHtml,
  safeParseOrRecoverJson,
} from "./safeJsonRecovery";
import {
  decodeQrStringToBlueprint,
  encodeBlueprintToQrString,
  generateQrMatrix,
} from "./qrProjectCodec";
import {
  applyPromptEditsToBlueprint,
  buildAiEditedBlueprint,
  createStarterManualBlueprint,
} from "./handoffConverter";
import { isAudioFile } from "./mediaProbe";

describe("VeloxCut AI — Safe JSON/HTML Recovery", () => {
  it("never throws on raw HTML responses and detects Drive restrictions cleanly", () => {
    const html = "<!DOCTYPE html><html><head><title>Sign in</title></head><body>Blocked</body></html>";
    const res = safeParseOrRecoverJson(html, {
      sourceName: "Drive Sync",
      sourceUrl: "https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz",
    });
    assert.equal(res.ok, false);
    assert.equal(res.isHtml, true);
    assert.equal(res.isDriveFolderRestricted, true);
    assert.ok(res.warning && res.warning.length > 0);
  });

  it("extracts accessible file IDs & direct download URLs from Drive HTML", () => {
    const html = `<div><a href="/file/d/1aBcDeFgHiJkLmNoPqRsTuVwXyZ012345/view">fx</a></div>`;
    const hits = extractGoogleDriveFileIdsFromHtml(html);
    assert.equal(hits.length, 1);
    assert.equal(hits[0].fileId, "1aBcDeFgHiJkLmNoPqRsTuVwXyZ012345");
    assert.ok(hits[0].downloadUrl.includes("drive.usercontent.google.com/download?id=1aBcDeFgHiJkLmNoPqRsTuVwXyZ012345"));
  });

  it("recovers markdown-fenced JSON, trailing commas, unescaped GLSL newlines, and truncated brackets", () => {
    const broken = '```json\n{"name":"Neon Pulse","customGlsl":"vec4 c = vec4(1.0);\ngl_FragColor = c;",\n```';
    const res = safeParseOrRecoverJson<{ name: string; customGlsl: string }>(broken, {
      sourceName: "Gemini",
    });
    assert.equal(res.ok, true);
    assert.equal(res.data?.name, "Neon Pulse");
    assert.ok(res.data?.customGlsl.includes("gl_FragColor"));
  });
});

describe("VeloxCut AI — Offline Project QR Matrix & Lossless Codec", () => {
  it("generates a valid square ISO QR matrix and roundtrips effects, LUTs, keyframes, curves & custom GLSL", async () => {
    const bp = createStarterManualBlueprint({
      ownerUid: "usr_qr_test",
      title: "Midnight Drift Cut",
      aspectRatio: "9:16",
      mediaFiles: [
        {
          mediaId: "med_clip_01",
          filename: "drift_run.mp4",
          type: "video",
          previewUrl: "https://cdn.example.com/drift.mp4",
          durationMs: 12000,
        },
      ],
    });

    const edited = applyPromptEditsToBlueprint({
      blueprint: bp,
      prompt: "phonk fast cut with neon chroma GLSL shader & speed ramp",
    }).blueprint;

    const encoded = await encodeBlueprintToQrString(edited, "https://veloxcut.app");
    assert.ok(encoded.qrUri.includes("project_qr=vc1"));
    assert.ok(encoded.token.length > 20);

    const matrix = generateQrMatrix(encoded.qrUri);
    assert.ok(matrix.size >= 21);
    assert.equal(matrix.modules.length, matrix.size);
    assert.equal(matrix.modules[0].length, matrix.size);

    const decoded = await decodeQrStringToBlueprint(encoded.qrUri, "usr_scan");
    assert.equal(decoded.title, edited.title);
    assert.equal(decoded.aspectRatio, "9:16");
    assert.equal(decoded.videoTrack.length, edited.videoTrack.length);
    assert.equal(decoded.videoTrack[0].adjustments.lutId, edited.videoTrack[0].adjustments.lutId);
    assert.ok(decoded.effectTrack.some((f) => Boolean(f.customGlsl)));
    assert.ok(decoded.textTrack.length >= 1);
  });
});

describe("VeloxCut AI — Structural Prompt-Driven AI Edit & Audio Discovery", () => {
  it("splits long clips structurally with beat transitions & custom GLSL effects while keeping mediaId", () => {
    const bp = createStarterManualBlueprint({
      ownerUid: "u1",
      title: "Long Vlog",
      aspectRatio: "9:16",
      mediaFiles: [
        {
          mediaId: "med_vlog_long",
          filename: "travel_vlog.mp4",
          type: "video",
          previewUrl: "blob:vlog",
          durationMs: 14000,
        },
      ],
    });

    const out = applyPromptEditsToBlueprint({
      blueprint: bp,
      prompt: "cut dead air every 2.2s and add phonk beat transitions",
    });

    assert.ok(out.blueprint.videoTrack.length >= 2, "Expected long video clip to split into multiple cuts");
    assert.ok(out.blueprint.videoTrack.every((c) => c.mediaId === "med_vlog_long"));
    assert.ok(out.blueprint.videoTrack[0].transitionOut, "Expected transition applied between split cuts");
    assert.ok(out.blueprint.effectTrack.some((fx) => Boolean(fx.customGlsl)), "Expected custom GLSL effect");

    const aiProj = buildAiEditedBlueprint({
      ownerUid: "u1",
      title: "AI Travel Highlight",
      prompt: "cinematic warm gold cut",
      aspectRatio: "16:9",
      resolution: "1080p",
      fps: 60,
      mediaFiles: [
        {
          mediaId: "med_vlog_long",
          filename: "travel_vlog.mp4",
          type: "video",
          previewUrl: "blob:vlog",
          durationMs: 12000,
        },
      ],
    });
    assert.equal(aiProj.sourceOrigin, "ai-edit-handoff");
    assert.ok(aiProj.videoTrack.length >= 2);
  });

  it("recognizes all common Android audio extensions and MIME types", () => {
    for (const name of ["beat.mp3", "voice.m4a", "track.aac", "wa.opus", "rec.3gp", "studio.flac", "memo.amr"]) {
      assert.equal(isAudioFile({ name, type: "" }), true, `Expected ${name} to match audio`);
    }
    assert.equal(isAudioFile({ name: "android_content_uri", type: "audio/mpeg" }), true);
    assert.equal(isAudioFile({ name: "photo.jpg", type: "image/jpeg" }), false);
  });
});
