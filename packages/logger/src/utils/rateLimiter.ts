import type { LogLevel, RateLimitConfig } from "@logger-types/index";

interface LevelBucket {
  tokens: number;
  lastRefill: number;
}

export class RateLimiter {
  private buckets = new Map<string, LevelBucket>();
  private lastCleanup = Date.now();
  private maxBuckets: number;

  constructor(private config: RateLimitConfig) {
    this.maxBuckets = config.maxBuckets ?? 10000;
  }

  check(level: string, key?: string): boolean {
    const maxTokens =
      this.config.levelOverrides?.[level as LogLevel] ??
      this.config.tokensPerInterval;

    if (this.config.store) {
      const res = this.config.store.check(level as LogLevel, key, maxTokens, this.config.intervalMs);
      if (res instanceof Promise) {
        res.catch(() => {});
        return true; // Optimistic pass
      }
      return res;
    }

    const now = Date.now();

    // Periodically clean up stale buckets to prevent memory leaks (every 1 minute)
    if (now - this.lastCleanup > 60000) {
      this.cleanup(now);
    }

    const bucketKey = key ? `${level}:${key}` : level;
    let bucket = this.buckets.get(bucketKey);

    if (!bucket) {
      if (this.buckets.size >= this.maxBuckets) {
        let oldestKey = bucketKey;
        let oldestTime = now;
        for (const [k, b] of this.buckets) {
          if (b.lastRefill < oldestTime) {
            oldestTime = b.lastRefill;
            oldestKey = k;
          }
        }
        this.buckets.delete(oldestKey);
      }
      bucket = { tokens: maxTokens, lastRefill: now };
      this.buckets.set(bucketKey, bucket);
    }

    const elapsed = now - bucket.lastRefill;
    if (elapsed >= this.config.intervalMs) {
      const intervals = Math.floor(elapsed / this.config.intervalMs);
      const tokensToAdd = intervals * this.config.tokensPerInterval;
      if (tokensToAdd > 0) {
        bucket.tokens = Math.min(bucket.tokens + tokensToAdd, maxTokens);
        bucket.lastRefill += intervals * this.config.intervalMs;
      }
    }

    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      return true;
    }
    return false;
  }

  private cleanup(now: number): void {
    this.lastCleanup = now;
    const expirationTime = this.config.intervalMs * 2;
    for (const [k, bucket] of this.buckets.entries()) {
      if (now - bucket.lastRefill > expirationTime) {
        this.buckets.delete(k);
      }
    }
  }

  reset(): void {
    this.buckets.clear();
  }
}

