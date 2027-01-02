export type CloseableMedia = VideoFrame | ImageBitmap | { close(): void };

export class LruFrameCache<T extends CloseableMedia = ImageBitmap> {
  private readonly maxEntries: number;
  private readonly cache = new Map<string, T>();

  constructor(maxEntries = 36) {
    this.maxEntries = Math.max(8, maxEntries);
  }

  get(key: string): T | undefined {
    const item = this.cache.get(key);
    if (!item) return undefined;
    // Refresh recency
    this.cache.delete(key);
    this.cache.set(key, item);
    return item;
  }

  set(key: string, value: T): void {
    if (this.cache.has(key)) {
      const old = this.cache.get(key);
      if (old && old !== value) this.safeClose(old);
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        const oldest = this.cache.get(oldestKey);
        if (oldest) this.safeClose(oldest);
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, value);
  }

  has(key: string): boolean {
    return this.cache.has(key);
  }

  clear(): void {
    for (const item of this.cache.values()) {
      this.safeClose(item);
    }
    this.cache.clear();
  }

  get size(): number {
    return this.cache.size;
  }

  private safeClose(media: CloseableMedia): void {
    try {
      if ("close" in media && typeof media.close === "function") {
        media.close();
      }
    } catch {
      // Ignore already-closed frames
    }
  }
}
