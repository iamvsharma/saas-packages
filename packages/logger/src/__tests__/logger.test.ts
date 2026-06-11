import { describe, it, expect, afterEach, vi } from "vitest";
import { createLogger } from "../core/createLogger";
import { initLogger, getLogger, isLoggerInitialized } from "../core/logger";
import { RateLimiter } from "../utils/rateLimiter";
import { MetricsCollector } from "../utils/metrics";
import { runWithContext, getRequestId, generateRequestId, getTraceContext } from "../context/requestContext";
import { errorSerializer } from "../utils/serializers";
import { HttpBatchStream } from "../transports";
import type { LoggerConfig } from "../types";

function getTestConfig(overrides: Partial<LoggerConfig> = {}): LoggerConfig {
  return {
    serviceName: "test-service",
    level: "silent",
    environment: "test",
    ...overrides,
  };
}

describe("createLogger", () => {
  it("creates a logger with the correct service name", () => {
    const logger = createLogger(getTestConfig({ level: "info" }));
    expect(logger).toBeDefined();
    expect(typeof logger.info).toBe("function");
  });

  it("logs without throwing", () => {
    const logger = createLogger(getTestConfig());
    expect(() => logger.info("test message")).not.toThrow();
  });

  it("supports context-first calling convention", () => {
    const logger = createLogger(getTestConfig());
    expect(() => logger.info({ requestId: "abc" }, "test")).not.toThrow();
  });

  it("supports message-first calling convention", () => {
    const logger = createLogger(getTestConfig());
    expect(() => logger.info("test", { requestId: "abc" })).not.toThrow();
  });
});

describe("initLogger / getLogger", () => {
  afterEach(() => {
    initLogger(getTestConfig({ level: "silent" }));
  });

  it("initializes and returns the same instance", () => {
    const logger1 = initLogger(getTestConfig());
    const logger2 = initLogger(getTestConfig({ serviceName: "other" }));
    expect(logger1).toBe(logger2);
  });

  it("returns fallback logger when not initialized", () => {
    const logger = getLogger();
    expect(() => logger.info("test")).not.toThrow();
    expect(logger.getLevel()).toBeDefined();
  });

  it("tracks initialization state", () => {
    expect(isLoggerInitialized()).toBe(true);
  });
});

describe("dynamic log level", () => {
  it("getLevel returns current level", () => {
    const logger = createLogger(getTestConfig({ level: "info" }));
    expect(logger.getLevel()).toBe("info");
  });

  it("setLevel changes level at runtime", () => {
    const logger = createLogger(getTestConfig({ level: "info" }));
    logger.setLevel("debug");
    expect(logger.getLevel()).toBe("debug");
  });
});

describe("child loggers", () => {
  it("creates a child logger with bound context", () => {
    const logger = createLogger(getTestConfig());
    const child = logger.child({ requestId: "req-123" });
    expect(() => child.info("child message")).not.toThrow();
  });

  it("returns same instance when no context provided", () => {
    const logger = createLogger(getTestConfig());
    const child = logger.child({});
    expect(() => child.info("no context child")).not.toThrow();
  });
});

describe("RateLimiter", () => {
  it("allows requests within rate limit", () => {
    const limiter = new RateLimiter({ tokensPerInterval: 10, intervalMs: 1000 });
    for (let i = 0; i < 10; i++) {
      expect(limiter.check("info")).toBe(true);
    }
  });

  it("blocks requests exceeding rate limit", () => {
    const limiter = new RateLimiter({ tokensPerInterval: 3, intervalMs: 10000 });
    expect(limiter.check("info")).toBe(true);
    expect(limiter.check("info")).toBe(true);
    expect(limiter.check("info")).toBe(true);
    expect(limiter.check("info")).toBe(false);
  });

  it("respects level-specific overrides", () => {
    const limiter = new RateLimiter({
      tokensPerInterval: 1,
      intervalMs: 10000,
      levelOverrides: { error: 5 },
    });
    expect(limiter.check("error")).toBe(true);
    expect(limiter.check("error")).toBe(true);
    expect(limiter.check("info")).toBe(true);
    expect(limiter.check("info")).toBe(false);
  });

  it("refills tokens over time", async () => {
    const limiter = new RateLimiter({ tokensPerInterval: 1, intervalMs: 50 });
    expect(limiter.check("info")).toBe(true);
    expect(limiter.check("info")).toBe(false);
    await new Promise((r) => setTimeout(r, 60));
    expect(limiter.check("info")).toBe(true);
  });

  it("resets all buckets", () => {
    const limiter = new RateLimiter({ tokensPerInterval: 1, intervalMs: 10000 });
    limiter.check("info");
    limiter.reset();
    expect(limiter.check("info")).toBe(true);
  });
});

describe("MetricsCollector", () => {
  it("starts at zero", () => {
    const metrics = new MetricsCollector();
    const snapshot = metrics.snapshot();
    expect(snapshot.totalWritten).toBe(0);
    expect(snapshot.totalDropped).toBe(0);
    expect(snapshot.totalErrors).toBe(0);
    expect(snapshot.totalRateLimited).toBe(0);
  });

  it("tracks written count", () => {
    const metrics = new MetricsCollector();
    metrics.incrementWritten();
    metrics.incrementWritten();
    expect(metrics.snapshot().totalWritten).toBe(2);
  });

  it("tracks dropped count", () => {
    const metrics = new MetricsCollector();
    metrics.incrementDropped();
    expect(metrics.snapshot().totalDropped).toBe(1);
  });

  it("tracks rate limited count", () => {
    const metrics = new MetricsCollector();
    metrics.incrementRateLimited();
    expect(metrics.snapshot().totalRateLimited).toBe(1);
  });

  it("tracks errors", () => {
    const metrics = new MetricsCollector();
    metrics.incrementErrors();
    expect(metrics.snapshot().totalErrors).toBe(1);
  });

  it("tracks current level", () => {
    const metrics = new MetricsCollector();
    metrics.setCurrentLevel("warn");
    expect(metrics.snapshot().currentLevel).toBe("warn");
  });

  it("resets all counters", () => {
    const metrics = new MetricsCollector();
    metrics.incrementWritten();
    metrics.incrementErrors();
    metrics.reset();
    const snapshot = metrics.snapshot();
    expect(snapshot.totalWritten).toBe(0);
    expect(snapshot.totalErrors).toBe(0);
  });

  it("provides metrics via logger.getMetrics()", () => {
    const logger = createLogger(getTestConfig());
    const metrics = logger.getMetrics();
    expect(metrics).toHaveProperty("totalWritten");
    expect(metrics).toHaveProperty("totalDropped");
    expect(metrics).toHaveProperty("totalErrors");
    expect(metrics).toHaveProperty("totalRateLimited");
    expect(metrics).toHaveProperty("bufferSize");
    expect(metrics).toHaveProperty("currentLevel");
  });
});

describe("request context", () => {
  it("generates unique request IDs", () => {
    const id1 = generateRequestId();
    const id2 = generateRequestId();
    expect(id1).not.toBe(id2);
  });

  it("getRequestId returns undefined outside context", () => {
    expect(getRequestId()).toBeUndefined();
  });

  it("runWithContext sets request context", () => {
    runWithContext({ requestId: "req-123" }, () => {
      expect(getRequestId()).toBe("req-123");
    });
  });

  it("runWithContext generates traceId when not provided", () => {
    runWithContext({ requestId: "req-1" }, () => {
      const trace = getTraceContext();
      expect(trace).toBeDefined();
      expect(trace!.traceId).toBeDefined();
      expect(trace!.traceId.length).toBe(32);
      expect(trace!.spanId.length).toBe(16);
    });
  });

  it("runWithContext preserves provided traceId", () => {
    runWithContext({ requestId: "req-1", traceId: "abc123", spanId: "def456" }, () => {
      const trace = getTraceContext();
      expect(trace!.traceId).toBe("abc123");
      expect(trace!.spanId).toBe("def456");
    });
  });

  it("supports nested runWithContext", () => {
    let outerTraceId: string | undefined;
    let innerTraceId: string | undefined;
    runWithContext({ requestId: "outer" }, () => {
      outerTraceId = getTraceContext()?.traceId;
      runWithContext({ requestId: "inner" }, () => {
        innerTraceId = getTraceContext()?.traceId;
      });
    });
    expect(outerTraceId).toBeDefined();
    expect(innerTraceId).toBeDefined();
    expect(outerTraceId).not.toBe(innerTraceId);
  });

  it("throws on invalid context", () => {
    expect(() => runWithContext(null as any, () => {})).toThrow("Invalid context");
  });
});

describe("logging context integration", () => {
  it("includes request context in logs", () => {
    const logger = createLogger(getTestConfig({ level: "info" }));
    runWithContext({ requestId: "req-456" }, () => {
      expect(() => logger.info("context test")).not.toThrow();
    });
  });

  it("merges explicit context with request context", () => {
    const logger = createLogger(getTestConfig({ level: "info" }));
    runWithContext({ requestId: "req-789" }, () => {
      expect(() => logger.info("merged", { userId: "user-1" })).not.toThrow();
    });
  });
});

describe("sampling", () => {
  it("sampleRate 1.0 logs everything", () => {
    const logger = createLogger(getTestConfig({ level: "info", sampleRate: 1.0 }));
    for (let i = 0; i < 100; i++) {
      logger.info("test");
    }
    expect(logger.getMetrics().totalWritten).toBeGreaterThanOrEqual(95);
  });

  it("sampleRate 0 drops everything", () => {
    const logger = createLogger(getTestConfig({ level: "info", sampleRate: 0 }));
    for (let i = 0; i < 10; i++) {
      logger.info("test");
    }
    expect(logger.getMetrics().totalDropped).toBe(10);
  });
});

describe("error resilience", () => {
  it("logging never throws even with bad context", () => {
    const logger = createLogger(getTestConfig());
    expect(() => logger.info("test", null as any)).not.toThrow();
    expect(() => logger.info("test", undefined as any)).not.toThrow();
  });

  it("fallback logger is safe to call", () => {
    const fallback = getLogger();
    expect(() => {
      fallback.trace("safe");
      fallback.debug("safe");
      fallback.info("safe");
      fallback.warn("safe");
      fallback.error("safe");
      fallback.fatal("safe");
      fallback.child({}).info("safe");
    }).not.toThrow();
  });
});

describe("redact", () => {
  it("redacts configured fields", () => {
    const logger = createLogger(getTestConfig({
      level: "info",
      redactFields: ["password", "token"],
    }));
    expect(() => logger.info("sensitive data")).not.toThrow();
  });
});

describe("destination config", () => {
  it("accepts custom destination config", () => {
    const config = getTestConfig({
      destination: { sync: false, minLength: 4096 },
    });
    const logger = createLogger(config);
    expect(logger).toBeDefined();
  });
});

describe("getMetrics returns accurate counts after operations", () => {
  it("reflects written and rate-limited counts", () => {
    const logger = createLogger(getTestConfig({
      level: "info",
      rateLimit: { tokensPerInterval: 2, intervalMs: 5000 },
    }));
    logger.info("first");
    logger.info("second");
    logger.info("third");
    const m = logger.getMetrics();
    expect(m.totalRateLimited).toBeGreaterThanOrEqual(1);
  });
});

describe("Key-Based Rate Limiting", () => {
  it("rate limits based on userId and avoids global lockout", () => {
    const logger = createLogger(getTestConfig({
      level: "info",
      rateLimit: { tokensPerInterval: 1, intervalMs: 5000 },
    }));

    // Log with userId: user1
    logger.info({ userId: "user1" }, "msg1");
    // Second log with same userId: user1 -> should be rate-limited
    logger.info({ userId: "user1" }, "msg2");
    
    // Log with userId: user2 -> should NOT be rate-limited (avoids global lockout)
    logger.info({ userId: "user2" }, "msg3");

    const m = logger.getMetrics();
    expect(m.totalRateLimited).toBe(1);
  });
});

describe("Error Serializer Production Stack Traces", () => {
  it("retains truncated stack trace in production", () => {
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      const err = new Error("Test error message\nLine 2\nLine 3\nLine 4\nLine 5\nLine 6\nLine 7\nLine 8");
      const result = errorSerializer(err);
      expect(result.stack).toBeDefined();
      const lineCount = result.stack.split("\n").length;
      expect(lineCount).toBeLessThanOrEqual(6);
    } finally {
      process.env.NODE_ENV = originalEnv;
    }
  });
});

describe("HttpBatchStream & Flush Support", () => {
  it("buffers logs and flushes them on demand", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    global.fetch = fetchMock;

    const stream = new HttpBatchStream({
      url: "http://example.com/logs",
      batchSize: 3,
      flushIntervalMs: 10000,
    });

    stream.write(JSON.stringify({ msg: "log1" }));
    stream.write(JSON.stringify({ msg: "log2" }));
    expect(fetchMock).not.toHaveBeenCalled();

    // Now write the third, which matches the batchSize of 3
    stream.write(JSON.stringify({ msg: "log3" }));
    
    // Allow flush to execute asynchronously
    await new Promise((r) => setTimeout(r, 10));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Call flush on logger
    const logger = createLogger(getTestConfig({
      level: "info",
      transports: [{ target: "http", options: { url: "http://example.com/logs", batchSize: 5 } }]
    }));
    logger.info("log4");
    await logger.flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("Early Exit and Concurrency Optimizations", () => {
  it("early exits without any wrapper overhead when log level is disabled", () => {
    const checkSpy = vi.spyOn(RateLimiter.prototype, "check");
    const logger = createLogger(getTestConfig({
      level: "info",
      rateLimit: { tokensPerInterval: 5, intervalMs: 5000 }
    }));

    // debug level is disabled (level is set to info)
    logger.debug("this should early exit immediately");
    expect(checkSpy).not.toHaveBeenCalled();
    checkSpy.mockRestore();
  });

  it("handles backpressure in HttpBatchStream by delaying write callbacks", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    global.fetch = fetchMock;

    const stream = new HttpBatchStream({
      url: "http://example.com/logs",
      batchSize: 2,
      maxQueueSize: 3,
    });

    // Write 1 and 2 -> triggers flush and clears queue
    let cbCount = 0;
    stream.write(JSON.stringify({ msg: "log1" }), () => cbCount++);
    stream.write(JSON.stringify({ msg: "log2" }), () => cbCount++);

    await new Promise((r) => setTimeout(r, 10));
    expect(cbCount).toBe(2);

    // Write 3 and 4 -> queue size becomes 2, not full yet (maxQueueSize is 3)
    stream.write(JSON.stringify({ msg: "log3" }), () => cbCount++);
    stream.write(JSON.stringify({ msg: "log4" }), () => cbCount++);

    // Now write 5 -> queue hits maxQueueSize limit (3 logs in queue: log3, log4, log5). 
    // Writing 6 should trigger backpressure (queue full)
    let backpressureCbCalled = false;
    stream.write(JSON.stringify({ msg: "log6" }), () => {
      backpressureCbCalled = true;
    });

    // The callback for 6 should NOT be called yet (due to backpressure)
    expect(backpressureCbCalled).toBe(false);

    // Manually flush to clear the queue
    await stream.flush();
    await new Promise((r) => setTimeout(r, 10));

    // Callback should now be called
    expect(backpressureCbCalled).toBe(true);
  });

  it("delegates checks to external RateLimitStore when configured", () => {
    const mockStore = {
      check: vi.fn().mockReturnValue(false),
    };

    const limiter = new RateLimiter({
      tokensPerInterval: 10,
      intervalMs: 1000,
      store: mockStore,
    });

    const allowed = limiter.check("info", "custom-user-key");
    expect(mockStore.check).toHaveBeenCalledWith("info", "custom-user-key", 10, 1000);
    expect(allowed).toBe(false);
  });

  it("does not mutate original context or request context on logging/redaction", () => {
    const logger = createLogger(getTestConfig({
      level: "info",
      redactFields: ["password", "nested.secret"]
    }));

    const originalContext = {
      userId: "user-123",
      password: "my-super-secret-password",
      nested: {
        secret: "token-123",
        other: "non-secret"
      }
    };

    runWithContext(originalContext, () => {
      logger.info("logging message containing secrets");
    });

    logger.info(originalContext, "logging with explicit parameter context");
    expect(originalContext.password).toBe("my-super-secret-password");
    expect(originalContext.nested.secret).toBe("token-123");
  });
});
