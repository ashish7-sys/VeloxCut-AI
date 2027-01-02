import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  classifyAssetEntryDeterministic,
  createInitialIngestProgress,
  DEV_ASSET_CATEGORIES,
  DEV_FREE_TIER_RACE_MODELS,
  hashPasswordScrypt,
  isPathSafeZipEntry,
  parseGoogleDriveUrl,
  recalcIngestProgressTotals,
  verifyPasswordTimingSafe,
} from "./devAssetIngestor";
import { IMMUTABLE_B2_PREFIXES } from "./storageB2";

describe("Developer Drive-to-B2 Live Asset Ingestor", () => {
  it("parses valid Google Drive file & folder links and blocks SSRF hosts", () => {
    const file = parseGoogleDriveUrl("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQr/view?usp=drivesdk");
    assert.equal(file?.kind, "file");
    assert.equal(file?.id, "1AbCdEfGhIjKlMnOpQr");
    assert.ok(file?.directDownloadUrl?.includes("drive.usercontent.google.com"));

    const folder = parseGoogleDriveUrl("https://drive.google.com/drive/folders/1NOhCn2xg3080IbLNkgsKy-YwLnUZDa4X");
    assert.equal(folder?.kind, "folder");
    assert.equal(folder?.id, "1NOhCn2xg3080IbLNkgsKy-YwLnUZDa4X");

    // SSRF & invalid protocol guards
    assert.equal(parseGoogleDriveUrl("http://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQr/view"), null);
    assert.equal(parseGoogleDriveUrl("http://169.254.169.254/latest/meta-data/"), null);
    assert.equal(parseGoogleDriveUrl("https://localhost:3000/file/d/1AbCdEfGhIjKlMnOpQr/view"), null);
    assert.equal(parseGoogleDriveUrl("https://evil.example.com/file/d/1AbCdEfGhIjKlMnOpQr/view"), null);
  });

  it("blocks ZIP path-traversal and unsafe entry names", () => {
    assert.equal(isPathSafeZipEntry("effects/zoom_blur.json"), true);
    assert.equal(isPathSafeZipEntry("luts/gold_noir.cube"), true);
    assert.equal(isPathSafeZipEntry("../evil.sh"), false);
    assert.equal(isPathSafeZipEntry("effects/../../etc/passwd"), false);
    assert.equal(isPathSafeZipEntry("/absolute/path.json"), false);
    assert.equal(isPathSafeZipEntry("C:\\Windows\\system32\\cmd.exe"), false);
  });

  it("classifies files cleanly into all 10 VeloxCut asset categories", () => {
    assert.equal(DEV_ASSET_CATEGORIES.length, 10);
    assert.equal(classifyAssetEntryDeterministic("effects/cyber_glow.glsl").kind, "effect");
    assert.equal(classifyAssetEntryDeterministic("transitions/whip_zoom.json").kind, "transition");
    assert.equal(classifyAssetEntryDeterministic("filters/warm_vintage.json").kind, "filter");
    assert.equal(classifyAssetEntryDeterministic("luts/kodak_2383.cube").kind, "lut");
    assert.equal(classifyAssetEntryDeterministic("text/neon_chrome_style.json").kind, "text-style");
    assert.equal(classifyAssetEntryDeterministic("text_animations/bounce_in.json").kind, "text-animation");
    assert.equal(classifyAssetEntryDeterministic("animations/elastic_combo.json").kind, "clip-animation");
    assert.equal(classifyAssetEntryDeterministic("sfx/808_sub_drop.mp3").kind, "sfx");
    assert.equal(classifyAssetEntryDeterministic("speed_curves/bullet_ramp.json").kind, "speed-curve");
    assert.equal(classifyAssetEntryDeterministic("overlays/film_burn_leak.png").kind, "overlay");
  });

  it("hashes and verifies developer passwords safely via scrypt + timingSafeEqual", () => {
    const { saltHex, hashHex } = hashPasswordScrypt("TestStrongPass!123");
    assert.equal(verifyPasswordTimingSafe("TestStrongPass!123", saltHex, hashHex), true);
    assert.equal(verifyPasswordTimingSafe("WrongPassword!123", saltHex, hashHex), false);
  });

  it("locks immutable B2 prefixes and races only active non-deprecated free-tier Gemini models", () => {
    assert.ok(IMMUTABLE_B2_PREFIXES.includes("immutable-assets/"));
    assert.ok(IMMUTABLE_B2_PREFIXES.includes("catalog/"));
    assert.ok(DEV_FREE_TIER_RACE_MODELS.length >= 3);
    assert.equal(
      DEV_FREE_TIER_RACE_MODELS.some((m) => String(m).includes("1.5") || String(m).includes("2.0-flash")),
      false,
    );
  });

  it("tracks completed, remaining, and percent accurately across all 10 parallel asset sections", () => {
    const snap = createInitialIngestProgress("pack.zip", {
      effect: 4,
      transition: 2,
      filter: 1,
      lut: 2,
      "text-style": 1,
      "text-animation": 1,
      "clip-animation": 1,
      sfx: 3,
      "speed-curve": 1,
      overlay: 2,
    });
    assert.equal(Object.keys(snap.sections).length, 10);
    assert.equal(snap.totalItems, 18);
    assert.equal(snap.completedItems, 0);
    assert.equal(snap.remainingItems, 18);
    assert.equal(snap.status, "running");

    snap.sections.effect.completed = 2;
    snap.sections.lut.completed = 2;
    snap.sections.sfx.completed = 1;
    recalcIngestProgressTotals(snap);

    assert.equal(snap.completedItems, 5);
    assert.equal(snap.remainingItems, 13);
    assert.equal(snap.sections.effect.remaining, 2);
    assert.equal(snap.sections.effect.percent, 50);
    assert.equal(snap.sections.lut.remaining, 0);
    assert.equal(snap.sections.lut.percent, 100);
    assert.equal(snap.overallPercent, Math.round((5 / 18) * 100));
  });
});
