import type { LoggerMetrics } from "../src/types";

export interface BenchConfig {
  scenario: string;
  concurrency: number;
  logsPerRequest: number;
  duration: number;
  rateLimitTokens: number;
  rateLimitInterval: number;
  throttleMax: number;
  sampleRate: number;
  transportType: "console" | "file" | "http" | "none";
  httpUrl: string;
  batchSize: number;
  flushIntervalMs: number;
  maxQueueSize: number;
  reporter: string;
  output: string;
  serverPort: number;
}

export interface MemorySnapshot {
  rssMB: number;
  heapUsedMB: number;
  heapTotalMB: number;
  externalMB: number;
}

export interface ScenarioResult {
  name: string;
  config: Partial<BenchConfig>;
  durationMs: number;
  metrics: LoggerMetrics;
  memory: MemorySnapshot;
  throughput: number;
  memoryHistory?: { timeSec: number; rssMB: number; heapUsedMB: number }[];
  bufferHistory?: { timeSec: number; size: number }[];
  errors?: string[];
}

export interface ScenarioModule {
  name: string;
  description: string;
  run(config: BenchConfig): Promise<ScenarioResult>;
}

export interface ReporterModule {
  name: string;
  write(results: ScenarioResult[], config: BenchConfig): Promise<void>;
}
