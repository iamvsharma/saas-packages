import http from "http";
import type { ScenarioModule, ScenarioResult } from "../types";
import { createLogger } from "../../src/core/createLogger";
import { initLogger } from "../../src/core/logger";
import { runWithContext } from "../../src/context/requestContext";
import type { LoggerConfig } from "../../src/types";

const server: ScenarioModule = {
  name: "server",
  description: "Starts an HTTP server that logs per-request — hit it with k6/Artillery for end-to-end load testing",

  async run(config): Promise<ScenarioResult> {
    const loggerConfig: LoggerConfig = {
      serviceName: "bench-server",
      level: "info",
      environment: "production",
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
        options: {
          url: config.httpUrl,
          batchSize: config.batchSize,
          flushIntervalMs: config.flushIntervalMs,
          maxQueueSize: config.maxQueueSize,
        },
      }];
    }

    const logger = initLogger(loggerConfig);

    const server = http.createServer((req, res) => {
      runWithContext(
        {
          requestId: crypto.randomUUID(),
          userId: (req.headers["x-user-id"] as string) || "anon",
        },
        () => {
          logger.info("request started", { method: req.method, path: req.url });
          res.statusCode = 200;
          res.end("ok");
          logger.info("request completed", { status: 200 });
        },
      );
    });

    await new Promise<void>((resolve) => server.listen(config.serverPort, resolve));

    console.log(`Server listening on http://localhost:${config.serverPort}`);
    console.log("Press Ctrl+C to stop");

    await new Promise<void>((_resolve) => {
      process.on("SIGINT", () => {
        server.close(() => _resolve());
      });
    });

    await logger.flush();

    return {
      name: "server",
      config: { ...config },
      durationMs: 0,
      metrics: logger.getMetrics(),
      memory: { rssMB: 0, heapUsedMB: 0, heapTotalMB: 0, externalMB: 0 },
      throughput: 0,
    };
  },
};

export default server;
