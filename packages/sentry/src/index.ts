import { createLogger } from "@vaibhav/logger";

const logger = createLogger({ serviceName: "sentry" });

export interface SentryConfig {
  dsn: string;
  environment?: string;
  release?: string;
  sampleRate?: number;
}

let sentryConfig: SentryConfig | null = null;
let sentryInitialized = false;

export function initSentry(config: SentryConfig): void {
  sentryConfig = config;
  sentryInitialized = true;
  logger.info("Sentry initialized", {
    environment: config.environment ?? "production",
    sampleRate: config.sampleRate ?? 1.0,
  });
}

export function captureException(error: Error, context?: Record<string, unknown>): void {
  if (!sentryInitialized) {
    logger.warn("Sentry not initialized, skipping exception capture");
    return;
  }

  logger.error("Exception captured", {
    err: error,
    sentry: true,
    dsn: sentryConfig?.dsn,
    ...context,
  });
}

export function captureMessage(message: string, level?: "info" | "warning" | "error"): void {
  if (!sentryInitialized) {
    return;
  }

  logger.info(`[Sentry:${level ?? "info"}] ${message}`, {
    sentry: true,
    dsn: sentryConfig?.dsn,
  });
}

export function isSentryInitialized(): boolean {
  return sentryInitialized;
}
