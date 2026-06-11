# @vaibhav/logger

Structured, high-performance logging built on [Pino](https://getpino.io) with request context propagation, rate limiting, throttling, sampling, redaction, and multi-transport support.

```
Throughput: ~618,000 logs/sec (tight loop, production mode)
```

---

## Installation

```sh
pnpm add @vaibhav/logger
```

---

## Quick Start

```ts
import { createLogger } from "@vaibhav/logger";

const logger = createLogger({
  serviceName: "my-app",
  level: "info",
  environment: "production",
});

logger.info("Hello world");
// => {"level":"info","time":"...","service":"my-app","environment":"production","msg":"Hello world"}
```

---

## Logger Configuration (`LoggerConfig`)

```ts
interface LoggerConfig {
  serviceName: string;
  level?: LogLevel;                    // "trace" | "debug" | "info" | "warn" | "error" | "fatal" | "silent"
  environment?: Environment;           // "development" | "production" | "test"
  redactFields?: readonly string[];    // Fields to redact (e.g. ["password", "token"])
  sampleRate?: number;                 // 0.0 to 1.0 — probability of keeping a log
  destination?: DestinationConfig;     // File/fd output (default: stdout)
  transports?: readonly TransportConfig[];  // Multi-transport routing
  rateLimit?: RateLimitConfig;         // Token-bucket rate limiter
  throttling?: ThrottleConfig;         // Sliding-window + dedup throttle
}
```

### `destination` — File or custom fd

```ts
{
  destination: {
    path: "/var/log/my-app.log",  // file path
    sync: false,                   // async writes (default)
    minLength: 4096,               // buffer before flush (bytes)
  }
}
```

### `transports` — Route logs to multiple destinations

Each transport can target a different output at a specific level:

```ts
{
  transports: [
    { target: "console", level: "info" },                          // pretty-print to stdout
    { target: "file", options: { destination: "/var/log/error.log" }, level: "error" },  // file
    { target: "http", options: { url: "https://ingest.example.com/logs" }, level: "warn" }, // HTTP
  ],
}
```

Built-in targets:

| `target` | Description | Options |
|---|---|---|
| `"console"` | Pretty-printed stdout (pino-pretty) | `colorize`, `translateTime`, `ignore` |
| `"file"` | Write to file (pino/file) | `destination` (path) |
| `"http"` | Batched HTTP POST (`HttpBatchStream`) | `url`, `batchSize`, `flushIntervalMs`, `maxQueueSize`, `maxPendingCallbacks` |
| *(any string)* | Passed through to `pino.transport()` | Any Pino-compatible transport |

#### HttpBatchStream defaults (tuned for 100k concurrency)

| Option | Default | Description |
|---|---|---|
| `batchSize` | 500 | Logs per HTTP request |
| `flushIntervalMs` | 200 | Max time between flushes (ms) |
| `maxQueueSize` | 50,000 | In-memory queue cap |
| `maxPendingCallbacks` | 100,000 | Backpressure callback cap (beyond this, logs are dropped) |

### `rateLimit` — Token-bucket rate limiting

```ts
{
  rateLimit: {
    tokensPerInterval: 1000,          // max logs per interval
    intervalMs: 1000,                 // refill interval (ms)
    levelOverrides: { error: 5000 },  // per-level overrides
    maxBuckets: 10000,                // max unique key buckets (prevents OOM)
    store: myExternalStore,           // external store for distributed rate limiting
  }
}
```

Rate limiting is applied **per-level** and optionally **per-key** (when `userId` is present in the log context). A noisy user cannot starve other users.

### `throttling` — Sliding-window + dedup

```ts
{
  throttling: {
    maxLogsPerSecond: 50000,   // hard cap (default: 1000)
    dedupIntervalMs: 60000,    // suppress duplicate messages within window (default)
  }
}
```

The throttle is applied **after** rate limiting and **before** sampling. It drops logs when the per-second cap is exceeded, and deduplicates repeated messages at the same level within the configured interval.

### `sampleRate` — Probabilistic sampling

```ts
{
  sampleRate: 0.1,  // keep only 10% of logs
}
```

Applied after rate limiting and throttling. At `sampleRate: 0`, all logs are dropped (useful for debugging noisy endpoints locally).

### `redactFields` — Sensitive data redaction

```ts
{
  redactFields: ["password", "token", "headers.authorization"],
}
```

Redacted fields are replaced with `[REDACTED]` in the output. Supports dot-notation paths and `*` wildcards (e.g., `"users.*.password"`).

---

## Logging

### Dual calling convention

```ts
// Message-first
logger.info("User logged in", { userId: "abc" });

// Context-first
logger.info({ userId: "abc" }, "User logged in");
```

### Error logging

```ts
try {
  // ...
} catch (err) {
  logger.error({ err }, "Operation failed");
}
```

Errors are serialized with `type`, `message`, `stack` (truncated to 6 lines in production), `code`, `statusCode`, and `cause`.

### Child loggers

```ts
const requestLogger = logger.child({ requestId: "req-123" });
requestLogger.info("Processing");  // includes requestId in every log
```

---

## Request Context Propagation

Use `runWithContext` to automatically attach tracing context to every log within an async scope.

```ts
import { runWithContext } from "@vaibhav/logger";

app.get("/api/users", (req, res) => {
  runWithContext(
    {
      requestId: req.id,
      userId: req.user.id,
      traceId: req.headers["x-trace-id"],
    },
    () => {
      // Every log call here automatically includes requestId, userId, traceId, spanId
      logger.info("Handling request");
      // => {"level":"info","requestId":"...","userId":"...","traceId":"...","spanId":"...","msg":"Handling request"}
    },
  );
});
```

### API

| Function | Returns | Description |
|---|---|---|
| `runWithContext(ctx, fn)` | `T` | Sets context for the duration of `fn`; auto-generates `traceId`/`spanId` if missing |
| `getRequestId()` | `string \| undefined` | Get the current request ID |
| `getTraceContext()` | `TraceContext \| undefined` | Get `{ traceId, spanId }` from current scope |
| `generateRequestId()` | `string` | UUID v4 |
| `generateTraceId()` | `string` | 32 hex chars (16 random bytes) |
| `generateSpanId()` | `string` | 16 hex chars (8 random bytes) |

---

## Singleton Pattern

For apps that want a single global logger:

```ts
import { initLogger, getLogger, isLoggerInitialized } from "@vaibhav/logger";

// Initialize once at startup
initLogger({ serviceName: "my-app", level: "info" });

// Use anywhere
const logger = getLogger();
logger.info("Hello");
```

`initLogger()` is idempotent — subsequent calls return the same instance. `getLogger()` returns a silent fallback if not initialized.

---

## Metrics

Every logger exposes real-time metrics:

```ts
const metrics = logger.getMetrics();
// {
//   totalWritten: 150000,
//   totalDropped: 0,
//   totalErrors: 0,
//   totalRateLimited: 45,
//   bufferSize: 0,       // HttpBatchStream queue depth
//   currentLevel: "info",
// }
```

---

## Flush

Gracefully drain pending logs before shutdown:

```ts
await logger.flush();
// Flushes Pino's internal buffer + all HttpBatchStream queues
```

---

## Dynamic log level

```ts
logger.setLevel("debug");  // Enable debug logs at runtime
logger.getLevel();         // => "debug"
```

---

## Benchmark

### Requirements

- Node.js >= 18
- `tsx` (install: `pnpm add -g tsx` or `npx tsx`)

### Run all scenarios

```sh
cd packages/logger

# Default: throughput scenario (1M logs, tight loop)
pnpm bench

# Or directly with tsx
npx tsx bench/index.ts
```

### Available scenarios

| Scenario | What it measures | Default config |
|---|---|---|
| `throughput` | Pure wrapper overhead — 1M `.info()` calls in a tight loop | 1,000,000 logs |
| `concurrent` | Burst throughput — N concurrent handlers × M logs each | 100,000 × 3 |
| `http-drain` | HTTP transport drain rate — echo server + `HttpBatchStream` | 10,000 × 3 |
| `memory` | Memory stability — sustained load for N seconds | 30s duration |
| `server` | HTTP server for k6/Artillery — logs per-request | port 3000 |

### Options

```sh
npx tsx bench/index.ts \
  --scenario concurrent \           # scenario name
  --concurrency 100000 \            # concurrent requests
  --logs-per-request 3 \            # logs per request
  --duration 30 \                   # test duration (seconds, for memory scenario)
  --rate-limit 50000 \              # rate limit tokens per interval
  --throttle 50000 \                # max logs per second
  --transport http \                # transport type: none | console | file | http
  --http-url http://localhost:9999/logs  # HTTP endpoint
  --batch-size 500 \                # HttpBatchStream batch size
  --reporter console \              # reporter: console | html | json
  --output ./report.html            # output file path
```

### Reporters

```sh
# Console (terminal table)
npx tsx bench/index.ts --reporter console

# HTML dashboard (self-contained, Chart.js)
npx tsx bench/index.ts --reporter html --output ./report.html
open ./report.html

# JSON (for CI/analysis)
npx tsx bench/index.ts --reporter json --output ./results.json
```

### HTTP load testing with k6

Install k6 (macOS):
```sh
brew install k6
```

Other platforms: [k6.io/docs/get-started/installation](https://k6.io/docs/get-started/installation/)

#### 1. Start the logger server

```sh
npx tsx packages/logger/bench/index.ts --scenario server --server-port 3000
```

#### 2. Create a k6 test script

`bench/k6-test.js`:
```js
import http from "k6/http";
import { check } from "k6";

export const options = {
  scenarios: {
    surge: {
      executor: "ramping-arrival-rate",
      preAllocatedVUs: 100000,
      maxVUs: 100000,
      stages: [
        { duration: "10s", target: 10000 },   // ramp up
        { duration: "30s", target: 100000 },  // scale to 100k
        { duration: "30s", target: 100000 },  // hold
      ],
    },
  },
  thresholds: {
    http_req_duration: ["p(95)<500"],          // 95% of requests under 500ms
    http_req_failed: ["rate<0.01"],            // < 1% failure rate
  },
};

export default function () {
  const res = http.get("http://localhost:3000/", {
    headers: { "x-user-id": `user-${__VU}` },
  });
  check(res, { "status 200": (r) => r.status === 200 });
}
```

#### 3. Run k6 and generate HTML report

```sh
# Run test, output JSON summary
k6 run bench/k6-test.js --summary-export /tmp/k6-summary.json

# Run with HTML report (requires k6 HTML reporter)
K6_WEB_DASHBOARD=true k6 run bench/k6-test.js

# Or use the official k6 dashboard output (k6 v0.57+)
k6 run bench/k6-test.js --out web-dashboard

# Save full JSON output for custom HTML generation
k6 run bench/k6-test.js --out json=/tmp/k6-results.json
```

#### 4. Generate a visual HTML report from k6 results

After saving JSON output, convert it to HTML:

```sh
# Option A: Use k6-reporter (Node.js)
npx k6-reporter /tmp/k6-results.json -o /tmp/k6-report.html
open /tmp/k6-report.html

# Option B: Use go-statsviz (Go)
k6 run bench/k6-test.js --out statsd

# Option C: Inline summary (built-in)
k6 run bench/k6-test.js --summary-trend-stats "avg,p(50),p(95),p(99),max"
```

#### 5. Check the logger metrics after the test

When you stop the logger server (Ctrl+C), the bench script prints the logger's internal metrics:

```
────────────────────────────────────────────────────────────
  Scenario: server
────────────────────────────────────────────────────────────
  Total written          45,230
  Total dropped          123
  Rate limited           0
  Buffer size            2,340
```

Key things to watch:
- **Buffer size** — should stay well below 50,000 (maxQueueSize). If it climbs, the HTTP transport can't drain fast enough
- **Dropped** — if > 0, the `maxPendingCallbacks` cap (100k) was hit; reduce batch size or increase flush rate
- **Error rate** — k6's `http_req_failed` threshold should stay < 1%

### Sample results

**Throughput** (1M logs):
```
Duration:       1.62s
Throughput:     618,429 logs/sec
Written:        1,000,000
Dropped:        0
```

**Concurrent** (50,000 × 3 logs):
```
Duration:       295ms
Throughput:     508,475 logs/sec
Written:        150,000
Dropped:        0
```

**HTTP drain** (10,000 × 3 with batchSize=500):
```
Duration:       574ms
Throughput:     52,265 logs/sec
Written:        30,000
Max buffer:     0
```

### Adding a new scenario

Create `bench/scenarios/foo.ts`:

```ts
import type { ScenarioModule, ScenarioResult } from "../types";

const foo: ScenarioModule = {
  name: "foo",
  description: "What this scenario tests",

  async run(config): Promise<ScenarioResult> {
    // ... your test logic ...
    return {
      name: "foo",
      config: { ...config },
      durationMs: elapsed,
      metrics: logger.getMetrics(),
      memory: takeMemorySnapshot(),
      throughput: Math.round(totalLogs / (elapsed / 1000)),
    };
  },
};

export default foo;
```

Then register it in `bench/index.ts`:

```ts
registerScenario("foo", () => import("./scenarios/foo").then((m) => m.default));
```

### Adding a new reporter

Create `bench/reporters/bar.ts`:

```ts
import type { ReporterModule, ScenarioResult, BenchConfig } from "../types";

const bar: ReporterModule = {
  name: "bar",
  async write(results: ScenarioResult[], config: BenchConfig): Promise<void> {
    // ... write results somewhere ...
  },
};

export default bar;
```

Then register it in `bench/index.ts`:

```ts
registerReporter("bar", () => import("./reporters/bar").then((m) => m.default));
```

---

## Architecture

```
Request Handler → wrapLogMethod (sync wrapper) → Pino (async buffer) → Transport(s)
                    ├─ detectCallStyle     (typeof check)
                    ├─ mergeContext        (AsyncLocalStorage + object spread)
                    ├─ RateLimiter.check   (token bucket, per-level/per-key)
                    ├─ ThrottleManager     (sliding-window + dedup)
                    ├─ Sampling            (Math.random)
                    ├─ Redact Tree         (in-place field redaction)
                    └─ Metrics             (counter increment)
```

### Pipeline order

1. **Level check** — skip if level is disabled (fast path, no wrapper overhead)
2. **Context merge** — combine AsyncLocalStorage context with caller context
3. **Rate limit** — token bucket; if rate-limited, increment counter and return
4. **Throttle** — sliding-window cap + message dedup; if capped, drop
5. **Sample** — probabilistic drop; if sampled out, drop and count
6. **Redact** — tree-based field redaction on the merged context
7. **Pino write** — serialize, apply Pino's built-in redact, write to stream(s)
8. **Metrics** — increment written counter

All steps 1–6 are synchronous and complete in ~3–8µs per call. The actual I/O (step 7) is async (Pino's internal buffer + transport streams).
