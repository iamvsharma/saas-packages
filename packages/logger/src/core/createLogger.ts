import pino from "pino";
import { Writable } from "stream";
import type { LoggerConfig, Logger, LogContext, Environment } from "@logger-types/index";
import { serializers } from "@utils/serializers";
import { mergeContext } from "@context/requestContext";
import { RateLimiter } from "@utils/rateLimiter";
import { MetricsCollector } from "@utils/metrics";
import { ThrottleManager } from "@utils/throttle";
import { buildTransport, HttpBatchStream } from "@transports/index";

type PinoInstance = pino.Logger;
type LogLevel = "trace" | "debug" | "info" | "warn" | "error" | "fatal";

function detectCallStyle(
  arg1: string | LogContext,
  arg2?: string | LogContext
): { message: string; context: LogContext | undefined } {
  if (typeof arg1 === "string") {
    return { message: arg1, context: arg2 as LogContext | undefined };
  }
  return { message: arg2 as string, context: arg1 };
}

function wrapLogMethod(
  pinoInstance: PinoInstance,
  level: LogLevel,
  sampleRate: number | undefined,
  rateLimiter: RateLimiter | null,
  metrics: MetricsCollector,
  throttleManager: ThrottleManager | null
) {
  const logFn = pinoInstance[level].bind(pinoInstance);

  return (arg1: string | LogContext, arg2?: string | LogContext): void => {
    if (!pinoInstance.isLevelEnabled(level)) {
      return;
    }
    try {
      const { message, context } = detectCallStyle(arg1, arg2);
      const merged = mergeContext(context);

      if (rateLimiter) {
        const rateLimitKey = merged?.userId as string | undefined;
        if (!rateLimiter.check(level, rateLimitKey)) {
          metrics.incrementRateLimited();
          return;
        }
      }

      if (throttleManager) {
        const result = throttleManager.shouldLog(message, level);
        if (!result.shouldLog) {
          metrics.incrementDropped();
          return;
        }
      }

      if (sampleRate !== undefined && Math.random() > sampleRate) {
        metrics.incrementDropped();
        return;
      }

      if (!merged) {
        logFn(message);
      } else {
        logFn(merged, message);
      }
      metrics.incrementWritten();
    } catch {
      metrics.incrementErrors();
    }
  };
}

function createLoggerFromPino(
  pinoInstance: PinoInstance,
  sampleRate: number | undefined,
  rateLimiter: RateLimiter | null,
  metrics: MetricsCollector,
  customStreams: Writable[] = [],
  throttleManager: ThrottleManager | null = null
): Logger {
  const boundLog = (level: LogLevel) =>
    wrapLogMethod(pinoInstance, level, sampleRate, rateLimiter, metrics, throttleManager) as Logger[typeof level];

  return {
    trace: boundLog("trace"),
    debug: boundLog("debug"),
    info: boundLog("info"),
    warn: boundLog("warn"),
    error: boundLog("error"),
    fatal: boundLog("fatal"),

    child(context: LogContext): Logger {
      if (!context || Object.keys(context).length === 0) {
        return createLoggerFromPino(pinoInstance, sampleRate, rateLimiter, metrics, customStreams, throttleManager);
      }
      const child = pinoInstance.child(context);
      return createLoggerFromPino(child, sampleRate, rateLimiter, metrics, customStreams, throttleManager);
    },

    setLevel(level: string): void {
      pinoInstance.level = level;
      metrics.setCurrentLevel(level);
    },

    getLevel() {
      return pinoInstance.level as LogLevel;
    },

    getMetrics() {
      const snapshot = metrics.snapshot();
      const bufferSize = customStreams.reduce((sum, s) => {
        if (s instanceof HttpBatchStream) {
          return sum + s.getQueueLength();
        }
        return sum;
      }, 0);
      return { ...snapshot, bufferSize };
    },

    async flush() {
      pinoInstance.flush();
      await Promise.all(
        customStreams.map((s) => {
          if (s && typeof (s as any).flush === "function") {
            return (s as any).flush();
          }
          return Promise.resolve();
        })
      );
    },
  };
}

export function createLogger(config: LoggerConfig): Logger {
  const {
    serviceName,
    environment = process.env.NODE_ENV ?? "development",
    redactFields = [],
    sampleRate,
    destination: destConfig,
    transports,
    rateLimit: rateLimitConfig,
    throttling: throttlingConfig,
  } = config;

  const level =
    config.level ??
    (environment === "development" ? "debug" : "info");

  const isDev = environment === "development";

  const base = Object.freeze({
    service: serviceName,
    environment,
  });

  const pinoOptions: pino.LoggerOptions = {
    name: serviceName,
    level,
    redact: {
      paths: [...redactFields],
      censor: "[REDACTED]",
    },
    serializers,
    base,
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      level(label) {
        return { level: label };
      },
    },
  };

  let destStream: pino.DestinationStream | undefined;
  if (destConfig) {
    const destOpts: Record<string, unknown> = {
      sync: destConfig.sync ?? false,
      minLength: destConfig.minLength ?? 4096,
      mkdir: true,
    };
    if (destConfig.path) destOpts.dest = destConfig.path;
    if (destConfig.fd !== undefined) destOpts.dest = destConfig.fd;
    destStream = pino.destination(destOpts);
  }

  const prettyTransport = isDev && !destConfig
    ? {
        target: "pino-pretty" as const,
        options: {
          colorize: true,
          translateTime: "SYS:standard",
          ignore: "pid,hostname",
        },
      }
    : undefined;

  let pinoInstance: PinoInstance;
  const customStreams: Writable[] = [];

  if (transports && transports.length > 0) {
    const streams: pino.StreamEntry[] = [];

    for (const t of transports) {
      const resolved = buildTransport(t, environment as Environment);
      if (resolved) {
        if (resolved instanceof Writable) {
          streams.push({
            stream: resolved,
            level: t.level as pino.Level,
          });
          customStreams.push(resolved);
        } else {
          streams.push({
            stream: pino.transport({
              target: resolved.target,
              options: resolved.options,
            }),
            level: t.level as pino.Level,
          });
        }
      }
    }

    if (destStream) {
      streams.push({ stream: destStream });
    }

    const multistream = pino.multistream(streams, { dedupe: true });
    pinoInstance = pino(pinoOptions, multistream);
  } else if (destStream) {
    pinoInstance = pino(pinoOptions, destStream);
  } else if (prettyTransport) {
    pinoOptions.transport = prettyTransport;
    pinoInstance = pino(pinoOptions);
  } else {
    pinoInstance = pino(pinoOptions);
  }

  const metrics = new MetricsCollector();
  metrics.setCurrentLevel(level);

  const rateLimiter = rateLimitConfig ? new RateLimiter(rateLimitConfig) : null;

  const throttleManager = throttlingConfig ? new ThrottleManager(throttlingConfig) : null;

  return createLoggerFromPino(pinoInstance, sampleRate, rateLimiter, metrics, customStreams, throttleManager);
}
