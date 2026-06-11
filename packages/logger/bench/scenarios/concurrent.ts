import type { ScenarioModule, ScenarioResult } from "../types";
import { createLogger } from "../../src/core/createLogger";
import { takeMemorySnapshot } from "../utils/metrics";
import type { LoggerConfig } from "../../src/types";

const concurrent: ScenarioModule = {
  name: "concurrent",
  description: "Fires N concurrent request handlers each logging M times, measures total throughput and memory",

  async run(config): Promise<ScenarioResult> {
    const TOTAL_LOGS = config.concurrency * config.logsPerRequest;

    const loggerConfig: LoggerConfig = {
      serviceName: "bench-concurrent",
      level: "info",
      environment: "production",
      destination: { path: "/dev/null", sync: false },
    };

    if (config.sampleRate >= 0) loggerConfig.sampleRate = config.sampleRate;
    if (config.rateLimitTokens > 0) {
      loggerConfig.rateLimit = {
        tokensPerInterval: config.rateLimitTokens,
        intervalMs: config.rateLimitInterval,
        maxBuckets: Math.min(config.concurrency * 2, 100000),
      };
    }
    if (config.throttleMax > 0) {
      loggerConfig.throttling = { maxLogsPerSecond: config.throttleMax };
    }
    if (config.transportType === "http") {
      loggerConfig.transports = [{
        target: "http",
        options: {
          url: config.httpUrl,
          batchSize: config.batchSize,
          flushIntervalMs: config.flushIntervalMs,
          maxQueueSize: config.maxQueueSize,
        },
      }];
    }

    const logger = createLogger(loggerConfig);

    const memBefore = takeMemorySnapshot();
    const start = Date.now();
    const memoryHistory: { timeSec: number; rssMB: number; heapUsedMB: number }[] = [];
    const bufferHistory: { timeSec: number; size: number }[] = [];

    const monitor = setInterval(() => {
      const elapsed = (Date.now() - start) / 1000;
      const mem = takeMemorySnapshot();
      memoryHistory.push({ timeSec: elapsed, rssMB: mem.rssMB, heapUsedMB: mem.heapUsedMB });
      bufferHistory.push({ timeSec: elapsed, size: logger.getMetrics().bufferSize });
    }, 1000);

    const promises = Array.from({ length: config.concurrency }, (_, i) =>
      Promise.resolve().then(() => {
        for (let j = 0; j < config.logsPerRequest; j++) {
          logger.info(
            { userId: `user-${i % 50000}`, requestId: `req-${i}` },
            `log ${j} from request ${i}`,
          );
        }
      }),
    );

    await Promise.all(promises);
    await logger.flush();

    clearInterval(monitor);

    const elapsed = Date.now() - start;
    const memAfter = takeMemorySnapshot();
    const metrics = logger.getMetrics();

    return {
      name: "concurrent",
      config: { ...config },
      durationMs: elapsed,
      metrics,
      memory: memAfter,
      throughput: Math.round(TOTAL_LOGS / (elapsed / 1000)),
      memoryHistory,
      bufferHistory,
      errors: [],
    };
  },
};

export default concurrent;
