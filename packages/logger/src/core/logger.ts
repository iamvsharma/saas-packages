import type { Logger, LoggerConfig, LoggerMetrics } from "@logger-types/index";
import { createLogger } from "@core/createLogger";

let defaultLogger: Logger | null = null;
let initialized = false;

function createFallbackLogger(): Logger {
  const noop = () => {};
  const fallbackMetrics: LoggerMetrics = {
    totalWritten: 0,
    totalDropped: 0,
    totalErrors: 0,
    totalRateLimited: 0,
    bufferSize: 0,
    currentLevel: "silent",
  };
  return {
    trace: noop,
    debug: noop,
    info: noop,
    warn: noop,
    error: noop,
    fatal: noop,
    child: () => createFallbackLogger(),
    setLevel: noop,
    getLevel: () => "silent",
    getMetrics: () => fallbackMetrics,
    flush: () => Promise.resolve(),
  };
}

export function initLogger(config: LoggerConfig): Logger {
  if (initialized && defaultLogger) {
    return defaultLogger;
  }

  const logger = createLogger(config);

  defaultLogger = logger;
  initialized = true;

  return logger;
}

export function getLogger(): Logger {
  if (!defaultLogger) {
    return createFallbackLogger();
  }

  return defaultLogger;
}

export function isLoggerInitialized(): boolean {
  return initialized;
}