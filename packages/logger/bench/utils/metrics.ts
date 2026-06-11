import type { MemorySnapshot } from "../types";

export function takeMemorySnapshot(): MemorySnapshot {
  const mem = process.memoryUsage();
  return {
    rssMB: Math.round((mem.rss / 1024 / 1024) * 100) / 100,
    heapUsedMB: Math.round((mem.heapUsed / 1024 / 1024) * 100) / 100,
    heapTotalMB: Math.round((mem.heapTotal / 1024 / 1024) * 100) / 100,
    externalMB: Math.round((mem.external / 1024 / 1024) * 100) / 100,
  };
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms.toFixed(0)}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(2)}s`;
  const min = Math.floor(ms / 60000);
  const sec = ((ms % 60000) / 1000).toFixed(1);
  return `${min}m ${sec}s`;
}

export function formatThroughput(logs: number, ms: number): string {
  const perSec = ms > 0 ? Math.round(logs / (ms / 1000)) : 0;
  return `${perSec.toLocaleString()} logs/sec`;
}
