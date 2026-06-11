import { Writable } from "stream";
import type { TransportConfig, Environment } from "@logger-types/index";

export interface HttpBatchTransportOptions {
  url: string;
  headers?: Record<string, string>;
  batchSize?: number;
  flushIntervalMs?: number;
  maxQueueSize?: number;
  maxPendingCallbacks?: number;
}

export class HttpBatchStream extends Writable {
  private queue: string[] = [];
  private timer: NodeJS.Timeout | null = null;
  private url: string;
  private headers: Record<string, string>;
  private batchSize: number;
  private flushIntervalMs: number;
  private maxQueueSize: number;
  private maxPendingCallbacks: number;
  private droppedDueToBackpressure = 0;
  private isSending = false;
  private pendingCallbacks: (() => void)[] = [];

  constructor(options: HttpBatchTransportOptions) {
    super({ objectMode: true });
    if (!options.url) {
      throw new Error("HTTP transport requires a url");
    }
    this.url = options.url;
    this.headers = {
      "Content-Type": "application/json",
      ...options.headers,
    };
    this.batchSize = options.batchSize ?? 500;
    this.flushIntervalMs = options.flushIntervalMs ?? 200;
    this.maxQueueSize = options.maxQueueSize ?? 50000;
    this.maxPendingCallbacks = options.maxPendingCallbacks ?? 100000;
  }

  _write(chunk: unknown, _encoding: BufferEncoding, callback: (error?: Error | null) => void): void {
    let logStr: string;
    if (typeof chunk === "string") {
      logStr = chunk;
    } else if (Buffer.isBuffer(chunk)) {
      logStr = chunk.toString("utf8");
    } else {
      logStr = JSON.stringify(chunk);
    }

    if (this.queue.length >= this.maxQueueSize) {
      if (this.pendingCallbacks.length >= this.maxPendingCallbacks) {
        this.droppedDueToBackpressure++;
        callback();
        return;
      }
      this.pendingCallbacks.push(() => {
        this.queue.push(logStr);
        this.processWrite(callback);
      });
      this.flush().catch(() => {});
    } else {
      this.queue.push(logStr);
      this.processWrite(callback);
    }
  }

  private processWrite(callback: (error?: Error | null) => void): void {
    if (this.queue.length >= this.batchSize) {
      this.flush()
        .then(() => callback())
        .catch((err) => callback(err));
    } else {
      this.startTimer();
      callback();
    }
  }

  private startTimer(): void {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush().catch(() => {});
    }, this.flushIntervalMs);
  }

  async flush(): Promise<void> {
    if (this.queue.length === 0 || this.isSending) return;

    this.isSending = true;
    const batch = this.queue.splice(0, this.batchSize);

    try {
      const parsedBatch = batch.map((item) => {
        try {
          return JSON.parse(item);
        } catch {
          return { message: item };
        }
      });

      await fetch(this.url, {
        method: "POST",
        headers: this.headers,
        body: JSON.stringify(parsedBatch),
      });
    } catch (err) {
      // Put logs back in the queue to retry, respecting capacity limits
      const spaceLeft = this.maxQueueSize - this.queue.length;
      if (spaceLeft > 0) {
        this.queue.unshift(...batch.slice(-spaceLeft));
      }
      throw err;
    } finally {
      this.isSending = false;

      // Drain pending callbacks once space is cleared in the queue
      while (this.queue.length < this.maxQueueSize && this.pendingCallbacks.length > 0) {
        const nextCallback = this.pendingCallbacks.shift();
        if (nextCallback) {
          nextCallback();
        }
      }

      if (this.queue.length > 0) {
        this.startTimer();
      }
    }
  }

  getQueueLength(): number {
    return this.queue.length;
  }

  getDroppedDueToBackpressure(): number {
    return this.droppedDueToBackpressure;
  }

  _destroy(err: Error | null, callback: (error?: Error | null) => void): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.flush()
      .then(() => callback(err))
      .catch((flushErr) => callback(flushErr || err));
  }
}

type PinoTransportOption =
  | { target: string; options: Record<string, unknown>; level?: string }
  | HttpBatchStream
  | undefined;

export function buildTransport(
  transportConfig: TransportConfig | undefined,
  environment: Environment
): PinoTransportOption {
  if (!transportConfig) {
    if (environment === "development") {
      return {
        target: "pino-pretty",
        options: {
          colorize: true,
          translateTime: "SYS:standard",
          ignore: "pid,hostname",
        },
      };
    }
    return undefined;
  }

  const { target, options = {} } = transportConfig;

  switch (target) {
    case "console": {
      return {
        target: "pino-pretty",
        options: {
          colorize: environment !== "production",
          translateTime: "SYS:standard",
          ignore: "pid,hostname",
          ...options,
        },
      };
    }

    case "file": {
      return {
        target: "pino/file",
        options: {
          ...options,
        },
      };
    }

    case "http": {
      const url = options?.url as string | undefined;
      if (!url) {
        console.warn("[logger] HTTP transport configured without url, falling back to stdout");
        return undefined;
      }
      return new HttpBatchStream({
        url,
        headers: options.headers as Record<string, string> | undefined,
        batchSize: options.batchSize as number | undefined,
        flushIntervalMs: options.flushIntervalMs as number | undefined,
        maxQueueSize: options.maxQueueSize as number | undefined,
        maxPendingCallbacks: options.maxPendingCallbacks as number | undefined,
      });
    }

    default: {
      return {
        target,
        options,
      };
    }
  }
}

export function createHttpDestination(url: string, headers?: Record<string, string>): Writable {
  return new HttpBatchStream({ url, headers });
}

