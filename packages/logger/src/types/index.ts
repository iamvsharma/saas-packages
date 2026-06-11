export type LogLevel =
  | "trace"
  | "debug"
  | "info"
  | "warn"
  | "error"
  | "fatal"
  | "silent";

export type Environment = "development" | "production" | "test";

export interface TransportConfig {
  readonly target: string;
  readonly options?: Record<string, unknown>;
  readonly level?: LogLevel;
}

export interface DestinationConfig {
  readonly path?: string;
  readonly fd?: number;
  readonly sync?: boolean;
  readonly minLength?: number;
}

export interface RateLimitStore {
  check(level: LogLevel, key?: string, limit?: number, intervalMs?: number): Promise<boolean> | boolean;
}

export interface RateLimitConfig {
  readonly tokensPerInterval: number;
  readonly intervalMs: number;
  readonly levelOverrides?: Partial<Record<LogLevel, number>>;
  readonly store?: RateLimitStore;
  readonly maxBuckets?: number;
}

export interface ThrottleConfig {
  readonly maxLogsPerSecond?: number;
  readonly dedupIntervalMs?: number;
}

export interface LoggerConfig {
  readonly serviceName: string;
  readonly level?: LogLevel;
  readonly environment?: Environment;
  readonly redactFields?: readonly string[];
  readonly sampleRate?: number;
  readonly destination?: DestinationConfig;
  readonly transports?: readonly TransportConfig[];
  readonly rateLimit?: RateLimitConfig;
  readonly throttling?: ThrottleConfig;
}

export interface TraceContext {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
}

export interface LogContext {
  requestId?: string;
  userId?: string;
  traceId?: string;
  spanId?: string;
  err?: Error;
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface LoggerMetrics {
  totalWritten: number;
  totalDropped: number;
  totalErrors: number;
  totalRateLimited: number;
  bufferSize: number;
  currentLevel: string;
}

export interface Logger {
  trace(message: string, context?: LogContext): void;
  trace(context: LogContext, message: string): void;

  debug(message: string, context?: LogContext): void;
  debug(context: LogContext, message: string): void;

  info(message: string, context?: LogContext): void;
  info(context: LogContext, message: string): void;

  warn(message: string, context?: LogContext): void;
  warn(context: LogContext, message: string): void;

  error(message: string, context?: LogContext): void;
  error(context: LogContext, message: string): void;

  fatal(message: string, context?: LogContext): void;
  fatal(context: LogContext, message: string): void;

  child<T extends LogContext>(context: T): Logger;

  setLevel(level: LogLevel): void;
  getLevel(): LogLevel;
  getMetrics(): LoggerMetrics;
  flush(): Promise<void>;
}
