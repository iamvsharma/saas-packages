import type { ScenarioModule, ScenarioResult } from "../types";
import { createLogger } from "../../src/core/createLogger";
import { takeMemorySnapshot, formatThroughput } from "../utils/metrics";
import type { LoggerConfig } from "../../src/types";

const throughput: ScenarioModule = {
  name: "throughput",
  description: "Measures pure logger wrapper overhead by calling .info() in a tight loop",

  async run(config): Promise<ScenarioResult> {
    const TOTAL_LOGS = 1_000_000;

    const loggerConfig: LoggerConfig = {
      serviceName: "bench-throughput",
      level: "info",
      environment: "production",
      destination: { path: "/dev/null", sync: false },
    };

    if (config.sampleRate >= 0) loggerConfig.sampleRate = config.sampleRate;
    if (config.rateLimitTokens > 0) {
      loggerConfig.rateLimit = {
        tokensPerInterval: config.rateLimitTokens,
        intervalMs: config.rateLimitInterval,
        maxBuckets: 50000,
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

    for (let i = 0; i < TOTAL_LOGS; i++) {
      logger.info(`throughput test log ${i}`);
    }

    await logger.flush();
    const elapsed = Date.now() - start;
    const memAfter = takeMemorySnapshot();
    const metrics = logger.getMetrics();

    return {
      name: "throughput",
      config: { ...config },
      durationMs: elapsed,
      metrics,
      memory: memAfter,
      throughput: Math.round(TOTAL_LOGS / (elapsed / 1000)),
      errors: [],
    };
  },
};

export default throughput;
