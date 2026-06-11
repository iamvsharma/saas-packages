import type { ThrottleConfig } from "@logger-types/index";

interface DedupEntry {
  count: number;
  firstSeen: number;
  lastSeen: number;
  lastLogged: number;
}

interface ShouldLogResult {
  shouldLog: boolean;
  repeatCount: number;
}

const DEFAULT_MAX_LOGS_PER_SECOND = 1000;
const DEFAULT_DEDUP_INTERVAL_MS = 60000;
const MAX_CACHE_SIZE = 2000;
const CLEANUP_THRESHOLD = 2500;

export class ThrottleManager {
  private dedupCache = new Map<string, DedupEntry>();
  private logsThisSecond = 0;
  private windowStart: number;
  private maxLogsPerSecond: number;
  private dedupIntervalMs: number;
  private droppedCount = 0;

  constructor(config?: ThrottleConfig) {
    this.maxLogsPerSecond = config?.maxLogsPerSecond ?? DEFAULT_MAX_LOGS_PER_SECOND;
    this.dedupIntervalMs = config?.dedupIntervalMs ?? DEFAULT_DEDUP_INTERVAL_MS;
    this.windowStart = Date.now();
  }

  shouldLog(message: string, level: string): ShouldLogResult {
    const now = Date.now();

    if (now - this.windowStart >= 1000) {
      this.logsThisSecond = 0;
      this.windowStart = now;
    }

    if (this.logsThisSecond >= this.maxLogsPerSecond) {
      this.droppedCount++;
      return { shouldLog: false, repeatCount: 1 };
    }

    const key = `${level}\x00${message}`;
    const entry = this.dedupCache.get(key);

    if (entry) {
      entry.count++;
      entry.lastSeen = now;

      if (now - entry.lastLogged < this.dedupIntervalMs) {
        return { shouldLog: false, repeatCount: entry.count };
      }

      entry.lastLogged = now;
      this.logsThisSecond++;
      return { shouldLog: true, repeatCount: entry.count };
    }

    this.dedupCache.set(key, {
      count: 1,
      firstSeen: now,
      lastSeen: now,
      lastLogged: now,
    });

    this.logsThisSecond++;

    if (this.dedupCache.size >= CLEANUP_THRESHOLD) {
      this.evictStale(now);
    }

    return { shouldLog: true, repeatCount: 1 };
  }

  getDroppedCount(): number {
    return this.droppedCount;
  }

  private evictStale(now: number): void {
    let deleted = 0;
    for (const [key, entry] of this.dedupCache) {
      if (now - entry.lastSeen > this.dedupIntervalMs * 3) {
        this.dedupCache.delete(key);
        deleted++;
      }
      if (this.dedupCache.size - deleted <= MAX_CACHE_SIZE) break;
    }
  }
}
