import http from "http";
import type { ScenarioModule, ScenarioResult } from "../types";
import { createLogger } from "../../src/core/createLogger";
import { takeMemorySnapshot } from "../utils/metrics";
import { HttpBatchStream } from "../../src/transports";
import type { LoggerConfig } from "../../src/types";

const httpDrain: ScenarioModule = {
  name: "http-drain",
  description: "Starts a local echo server, creates logger with HttpBatchStream, and measures drain rate vs fill rate",

  async run(config): Promise<ScenarioResult> {
    const TOTAL_LOGS = config.concurrency * config.logsPerRequest;

    const echoServer = http.createServer((_req, res) => {
      let body = "";
      _req.on("data", (c: string) => (body += c));
      _req.on("end", () => res.end("ok"));
    });

    await new Promise<void>((resolve) => echoServer.listen(0, "127.0.0.1", resolve));
    const port = (echoServer.address() as any).port;
    const url = `http://127.0.0.1:${port}/logs`;

    const loggerConfig: LoggerConfig = {
      serviceName: "bench-http-drain",
      level: "info",
      environment: "production",
      transports: [{
        target: "http",
        options: {
          url,
          batchSize: config.batchSize,
          flushIntervalMs: config.flushIntervalMs,
          maxQueueSize: config.maxQueueSize,
        },
      }],
    };

    const logger = createLogger(loggerConfig);

    const memBefore = takeMemorySnapshot();
    const start = Date.now();
    const bufferHistory: { timeSec: number; size: number }[] = [];

    const monitor = setInterval(() => {
      const elapsed = (Date.now() - start) / 1000;
      bufferHistory.push({ timeSec: elapsed, size: logger.getMetrics().bufferSize });
    }, 100);

    const promises = Array.from({ length: config.concurrency }, (_, i) =>
      Promise.resolve().then(() => {
        for (let j = 0; j < config.logsPerRequest; j++) {
          logger.info({ requestId: `req-${i}` }, `http-drain log ${j} from ${i}`);
        }
      }),
    );

    await Promise.all(promises);
    await logger.flush();
    await new Promise((r) => setTimeout(r, 500));

    clearInterval(monitor);
    echoServer.close();

    const elapsed = Date.now() - start;
    const memAfter = takeMemorySnapshot();
    const metrics = logger.getMetrics();

    const maxBuffer = bufferHistory.reduce((m, b) => Math.max(m, b.size), 0);

    const errors: string[] = [];
    if (maxBuffer >= config.maxQueueSize * 0.9) {
      errors.push(`Queue nearly overflowed: ${maxBuffer}/${config.maxQueueSize}`);
    }

    const dropped = logger.getMetrics().totalDropped;
    if (dropped > 0) {
      errors.push(`${dropped} logs were dropped`);
    }

    return {
      name: "http-drain",
      config: { ...config },
      durationMs: elapsed,
      metrics,
      memory: memAfter,
      throughput: Math.round(TOTAL_LOGS / (elapsed / 1000)),
      bufferHistory,
      errors,
    };
  },
};

export default httpDrain;
