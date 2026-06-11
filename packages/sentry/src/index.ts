import { logInfo, logError } from "@vaibhav/logger";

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
  logInfo("Sentry initialized", {
    environment: config.environment ?? "production",
    sampleRate: config.sampleRate ?? 1.0,
  });
}

export function captureException(error: Error, context?: Record<string, unknown>): void {
  if (!sentryInitialized) {
    logWarn("Sentry not initialized, skipping exception capture");
    return;
  }

  logError("Exception captured", error, {
    sentry: true,
    dsn: sentryConfig?.dsn,
    ...context,
  });
}

export function captureMessage(message: string, level?: "info" | "warning" | "error"): void {
  if (!sentryInitialized) {
    return;
  }

  logInfo(`[Sentry:${level ?? "info"}] ${message}`, {
    sentry: true,
    dsn: sentryConfig?.dsn,
  });
}

export function isSentryInitialized(): boolean {
  return sentryInitialized;
}

function logWarn(message: string, context?: Record<string, unknown>): void {
  logInfo(`[WARN] ${message}`, context);
}
