export interface PlayheadCallbacks {
  onFrame: (timeSec: number, isScrubbing: boolean) => void;
  onSyncState?: (timeSec: number, isPlaying: boolean) => void;
  onEnded?: () => void;
}

export class PlayheadController {
  private rafId: number | null = null;
  private isPlaying = false;
  private isScrubbing = false;
  private currentTime = 0;
  private duration = 0;
  private lastPerfTime = 0;
  private pixelsPerSecond = 60;
  private scrubEndTimer: number | null = null;

  private playheadEl: HTMLElement | null = null;
  private timecodeEl: HTMLElement | null = null;
  private callbacks: PlayheadCallbacks;

  constructor(callbacks: PlayheadCallbacks) {
    this.callbacks = callbacks;
  }

  attachDOM(playheadEl: HTMLElement | null, timecodeEl: HTMLElement | null): void {
    this.playheadEl = playheadEl;
    this.timecodeEl = timecodeEl;
    this.updateDOM(this.currentTime);
  }

  setTimelineMeta(duration: number, pixelsPerSecond: number): void {
    this.duration = Math.max(0, duration);
    this.pixelsPerSecond = Math.max(10, pixelsPerSecond);
    this.updateDOM(this.currentTime);
  }

  play(): void {
    if (this.isPlaying || this.duration <= 0) return;
    if (this.currentTime >= this.duration) this.currentTime = 0;
    this.isPlaying = true;
    this.isScrubbing = false;
    this.lastPerfTime = performance.now();
    this.callbacks.onSyncState?.(this.currentTime, true);
    this.tick();
  }

  pause(): void {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.callbacks.onSyncState?.(this.currentTime, false);
  }

  scrubTo(timeSec: number): void {
    this.pause();
    this.isScrubbing = true;
    this.currentTime = Math.max(0, Math.min(this.duration, timeSec));
    this.updateDOM(this.currentTime);
    // Low-latency draft frame during active scrub
    this.callbacks.onFrame(this.currentTime, true);

    if (this.scrubEndTimer !== null) window.clearTimeout(this.scrubEndTimer);
    this.scrubEndTimer = window.setTimeout(() => {
      this.isScrubbing = false;
      // Full-quality frame once finger stops
      this.callbacks.onFrame(this.currentTime, false);
      this.callbacks.onSyncState?.(this.currentTime, false);
    }, 80);
  }

  seekTo(timeSec: number): void {
    this.currentTime = Math.max(0, Math.min(this.duration, timeSec));
    this.updateDOM(this.currentTime);
    this.callbacks.onFrame(this.currentTime, false);
    this.callbacks.onSyncState?.(this.currentTime, this.isPlaying);
  }

  getTime(): number {
    return this.currentTime;
  }

  getScrubbing(): boolean {
    return this.isScrubbing;
  }

  destroy(): void {
    this.pause();
    if (this.scrubEndTimer !== null) window.clearTimeout(this.scrubEndTimer);
  }

  private tick = (): void => {
    if (!this.isPlaying) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastPerfTime) / 1000);
    this.lastPerfTime = now;

    this.currentTime += dt;
    if (this.currentTime >= this.duration) {
      this.currentTime = this.duration;
      this.updateDOM(this.currentTime);
      this.callbacks.onFrame(this.currentTime, false);
      this.pause();
      this.callbacks.onEnded?.();
      return;
    }

    this.updateDOM(this.currentTime);
    this.callbacks.onFrame(this.currentTime, false);
    this.rafId = requestAnimationFrame(this.tick);
  };

  private updateDOM(timeSec: number): void {
    if (this.playheadEl) {
      const x = timeSec * this.pixelsPerSecond;
      this.playheadEl.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`;
    }
    if (this.timecodeEl) {
      this.timecodeEl.textContent = this.formatTimecode(timeSec);
    }
  }

  private formatTimecode(sec: number): string {
    const mins = Math.floor(sec / 60);
    const secs = Math.floor(sec % 60);
    const ms = Math.floor((sec % 1) * 100);
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(ms).padStart(2, "0")}`;
  }
}
