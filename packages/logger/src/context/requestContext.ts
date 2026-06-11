import { AsyncLocalStorage } from "async_hooks";
import { randomUUID, randomBytes } from "crypto";
import type { LogContext, TraceContext } from "../types";

const asyncLocalStorage = new AsyncLocalStorage<LogContext>();

export function getRequestContext(): LogContext | undefined {
  return asyncLocalStorage.getStore();
}

export function getRequestId(): string | undefined {
  return asyncLocalStorage.getStore()?.requestId;
}

export function generateRequestId(): string {
  return randomUUID();
}

export function generateTraceId(): string {
  return randomBytes(16).toString("hex");
}

export function generateSpanId(): string {
  return randomBytes(8).toString("hex");
}

export function getTraceContext(): TraceContext | undefined {
  const ctx = asyncLocalStorage.getStore();
  if (!ctx?.traceId || !ctx?.spanId) return undefined;
  return {
    traceId: ctx.traceId as string,
    spanId: ctx.spanId as string,
  };
}

export function runWithContext<T>(
  ctx: LogContext,
  fn: () => T
): T {
  if (!ctx || typeof ctx !== "object") {
    throw new Error("Invalid context");
  }

  const safeCtx: LogContext = { ...ctx };

  if (!safeCtx.traceId) {
    safeCtx.traceId = generateTraceId();
  }
  if (!safeCtx.spanId) {
    safeCtx.spanId = generateSpanId();
  }

  return asyncLocalStorage.run(safeCtx, fn);
}

export function mergeContext(
  context?: LogContext
): Record<string, unknown> | undefined {
  if (!context) {
    return asyncLocalStorage.getStore();
  }

  const requestCtx = asyncLocalStorage.getStore();

  if (!requestCtx) return context;

  return { ...requestCtx, ...context };
}
