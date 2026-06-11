type SerializedError = {
  type?: string;
  message: string;
  stack?: string;
  code?: string | number;
  statusCode?: number;
  cause?: unknown;
};

const MAX_MESSAGE_LENGTH = 500;

function safeString(value: unknown): string {
  const str = String(value);
  return str.length > MAX_MESSAGE_LENGTH
    ? str.slice(0, MAX_MESSAGE_LENGTH) + "..."
    : str;
}

export function errorSerializer(err: unknown): SerializedError {
  if (!err) {
    return { message: "Unknown error" };
  }

  // Standard Error
  if (err instanceof Error) {
    const result: SerializedError = {
      type: err.constructor.name,
      message: safeString(err.message),
    };

    // Truncate stack trace in production to save space, but retain top frames for debugging
    if (err.stack) {
      if (process.env.NODE_ENV !== "production") {
        result.stack = err.stack;
      } else {
        result.stack = err.stack.split("\n").slice(0, 6).join("\n");
      }
    }

    const nodeErr = err as NodeJS.ErrnoException;
    if (nodeErr.code) result.code = nodeErr.code;

    const httpErr = err as { statusCode?: number; status?: number };
    const statusCode = httpErr.statusCode ?? httpErr.status;
    if (statusCode !== undefined) result.statusCode = statusCode;

    // Support modern Error.cause
    if ("cause" in err) {
      result.cause = (err as Error & { cause?: unknown }).cause;
    }

    return result;
  }

  // Non-error object (SAFE fallback)
  if (typeof err === "object") {
    return {
      message: "[Non-Error object logged]",
    };
  }

  // Primitive fallback
  return {
    message: safeString(err),
  };
}

export const serializers = {
  err: errorSerializer,
  error: errorSerializer,
};