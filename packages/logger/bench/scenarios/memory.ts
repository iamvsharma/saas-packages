import type { ScenarioModule, ScenarioResult } from "../types";
import { createLogger } from "../../src/core/createLogger";
import { takeMemorySnapshot } from "../utils/metrics";
import type { LoggerConfig } from "../../src/types";

const memory: ScenarioModule = {
  name: "memory",
  description: "Sustained load for N seconds, samples memory every second to detect leaks",

  async run(config): Promise<ScenarioResult> {
    const loggerConfig: LoggerConfig = {
      serviceName: "bench-memory",
      level: "info",
      environment: "production",
      destination: { path: "/dev/null", sync: false },
    };

    if (config.rateLimitTokens > 0) {
      loggerConfig.rateLimit = {
        tokensPerInterval: config.rateLimitTokens,
        intervalMs: config.rateLimitInterval,
        maxBuckets: 100000,
      };
    }
    if (config.throttleMax > 0) {
      loggerConfig.throttling = { maxLogsPerSecond: config.throttleMax };
    }
    if (config.transportType === "http") {
      loggerConfig.transports = [{
        target: "http",
        options: { url: config.httpUrl, batchSize: config.batchSize },
      }];
    }

    const logger = createLogger(loggerConfig);

    const memBefore = takeMemorySnapshot();
    const start = Date.now();
    const memoryHistory: { timeSec: number; rssMB: number; heapUsedMB: number }[] = [];
    let totalLogs = 0;
    let batch = 0;

    const endTime = start + config.duration * 1000;

    while (Date.now() < endTime) {
      const BATCH_SIZE = 10000;
      for (let i = 0; i < BATCH_SIZE; i++) {
        logger.info(
          { userId: `user-${(batch * BATCH_SIZE + i) % 50000}`, batch: batch.toString() },
          `memory test iteration ${batch}-${i}`,
        );
      }
      totalLogs += BATCH_SIZE;
      batch++;

      const elapsed = (Date.now() - start) / 1000;
      const mem = takeMemorySnapshot();
      memoryHistory.push({ timeSec: elapsed, rssMB: mem.rssMB, heapUsedMB: mem.heapUsedMB });
    }

    await logger.flush();
    const elapsed = Date.now() - start;
    const memAfter = takeMemorySnapshot();
    const metrics = logger.getMetrics();

    const rssGrowth = memAfter.rssMB - memBefore.rssMB;
    const heapGrowth = memAfter.heapUsedMB - memBefore.heapUsedMB;

    const errors: string[] = [];
    if (rssGrowth > 500) {
      errors.push(`High RSS growth: ${rssGrowth.toFixed(1)}MB over ${config.duration}s`);
    }

    return {
      name: "memory",
      config: { ...config },
      durationMs: elapsed,
      metrics,
      memory: memAfter,
      throughput: Math.round(totalLogs / (elapsed / 1000)),
      memoryHistory,
      errors,
    };
  },
};

export default memory;
