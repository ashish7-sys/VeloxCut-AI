import test from "node:test";
import assert from "node:assert/strict";
import { LruFrameCache } from "./memory/LruFrameCache";
import { computeAdaptiveProxySize } from "./preview/GpuPreviewRenderer";
import { PlayheadController } from "./preview/PlayheadController";
import {
  buildFrameAccurateChunks,
  detectOptimalConcurrency,
} from "./export/DeviceConcurrency";
import { computeFrameTimestampUs } from "./localVideoExporter";

interface MockBitmap {
  id: string;
  closed: boolean;
  width: number;
  height: number;
  close(): void;
}

function makeMockBitmap(id: string): MockBitmap {
  return {
    id,
    closed: false,
    width: 100,
    height: 100,
    close() {
      this.closed = true;
    },
  };
}

test("LruFrameCache caps entries, refreshes recency on get(), and closes evicted/cleared bitmaps", () => {
  const cache = new LruFrameCache<MockBitmap>(8);
  const items: MockBitmap[] = [];
  for (let i = 0; i < 10; i++) {
    const bmp = makeMockBitmap(`f_${i}`);
    items.push(bmp);
    // Keep f_0 warm right before eviction occurs at index 8
    if (i === 8) {
      assert.ok(cache.get("f_0"));
    }
    cache.set(`f_${i}`, bmp);
  }

  assert.equal(cache.size, 8);
  // f_0 was refreshed before f_8 was inserted, so f_1 and f_2 were evicted & closed instead
  assert.equal(items[0].closed, false);
  assert.equal(items[1].closed, true);
  assert.equal(items[2].closed, true);
  assert.equal(cache.has("f_0"), true);
  assert.equal(cache.has("f_1"), false);
  assert.equal(cache.has("f_2"), false);

  cache.clear();
  assert.equal(cache.size, 0);
  for (const bmp of items) {
    assert.equal(bmp.closed, true);
  }
});

test("computeAdaptiveProxySize caps preview <=720p even dims and keeps full export resolution", () => {
  const portraitProxy = computeAdaptiveProxySize(1080, 1920, true, 720);
  assert.ok(Math.max(portraitProxy.width, portraitProxy.height) <= 720);
  assert.equal(portraitProxy.width % 2, 0);
  assert.equal(portraitProxy.height % 2, 0);

  const fourKProxy = computeAdaptiveProxySize(3840, 2160, true, 720);
  assert.equal(fourKProxy.width, 720);
  assert.equal(fourKProxy.height, 406);

  const fullExport = computeAdaptiveProxySize(1080, 1920, false, 720);
  assert.deepEqual(fullExport, { width: 1080, height: 1920 });
});

test("detectOptimalConcurrency scales safely by RAM, duration, and 4K resolution", () => {
  assert.equal(
    detectOptimalConcurrency(
      { width: 1080, height: 1920, fps: 30, durationSec: 5, bitrate: 12_000_000 },
      { cores: 8, deviceMemoryGB: 8 },
    ),
    1,
  );
  assert.equal(
    detectOptimalConcurrency(
      { width: 2160, height: 3840, fps: 30, durationSec: 34, bitrate: 35_000_000 },
      { cores: 12, deviceMemoryGB: 16 },
    ),
    2,
  );
  assert.equal(
    detectOptimalConcurrency(
      { width: 1080, height: 1920, fps: 30, durationSec: 34, bitrate: 12_000_000 },
      { cores: 8, deviceMemoryGB: 8 },
    ),
    4,
  );
  assert.equal(
    detectOptimalConcurrency(
      { width: 1080, height: 1920, fps: 60, durationSec: 34, bitrate: 12_000_000 },
      { cores: 12, deviceMemoryGB: 16 },
    ),
    6,
  );
});

test("buildFrameAccurateChunks + computeFrameTimestampUs keep 34s @ 30fps at exact 34.00s", () => {
  const chunks = buildFrameAccurateChunks(34, 30, 12);
  assert.ok(chunks.length >= 2);
  assert.equal(chunks[0].startFrame, 0);

  let expectedStart = 0;
  for (const ch of chunks) {
    assert.equal(ch.startFrame, expectedStart);
    assert.ok(ch.endFrame > ch.startFrame);
    expectedStart = ch.endFrame;
  }
  assert.equal(expectedStart, 1020);

  let prevTs = -1;
  let lastEndUs = 0;
  for (let f = 0; f < 1020; f++) {
    const { timestampUs, durationUs } = computeFrameTimestampUs(f, 30);
    assert.ok(timestampUs > prevTs);
    prevTs = timestampUs;
    lastEndUs = timestampUs + durationUs;
  }
  assert.equal(lastEndUs, 34_000_000);
});

test("PlayheadController emits fast-draft scrubbing frames and settles cleanly", async () => {
  const origWindow = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).window = globalThis;

  try {
    const frames: Array<{ t: number; scrub: boolean }> = [];
    const playheadEl = { style: { transform: "" } } as unknown as HTMLElement;
    const timecodeEl = { textContent: "" } as unknown as HTMLElement;

    const ctrl = new PlayheadController({
      onFrame: (t, scrub) => frames.push({ t, scrub }),
    });
    ctrl.attachDOM(playheadEl, timecodeEl);
    ctrl.setTimelineMeta(34, 64);

    ctrl.scrubTo(12.5);
    assert.equal(ctrl.getScrubbing(), true);
    assert.equal(frames[frames.length - 1]?.scrub, true);
    assert.equal(frames[frames.length - 1]?.t, 12.5);
    assert.equal(playheadEl.style.transform, "translate3d(800.00px, 0, 0)");
    assert.equal(timecodeEl.textContent, "00:12.50");

    await new Promise((r) => setTimeout(r, 110));
    assert.equal(ctrl.getScrubbing(), false);
    assert.equal(frames[frames.length - 1]?.scrub, false);
    assert.equal(frames[frames.length - 1]?.t, 12.5);

    ctrl.seekTo(99);
    assert.equal(ctrl.getTime(), 34);
    ctrl.destroy();
  } finally {
    if (origWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = origWindow;
    }
  }
});
