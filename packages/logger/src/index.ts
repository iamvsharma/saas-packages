export function logInfo(message: string, context?: Record<string, unknown>): void {
  console.log(JSON.stringify({ level: "info", message, ...context }));
}

export function logError(message: string, error?: Error, context?: Record<string, unknown>): void {
  console.error(
    JSON.stringify({
      level: "error",
      message,
      error: error ? { name: error.name, message: error.message, stack: error.stack } : undefined,
      ...context,
    }),
  );
}

export function logWarn(message: string, context?: Record<string, unknown>): void {
  console.warn(JSON.stringify({ level: "warn", message, ...context }));
}

export function logDebug(message: string, context?: Record<string, unknown>): void {
  if (process.env.NODE_ENV !== "production") {
    console.debug(JSON.stringify({ level: "debug", message, ...context }));
  }
}
