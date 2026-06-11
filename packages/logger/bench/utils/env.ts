import type { BenchConfig } from "../types";

const HELP = `
Logger Load Testing Suite

Usage:
  npx tsx packages/logger/bench/index.ts [options]

Options:
  --scenario <name>       Scenario to run (throughput, concurrent, http-drain, memory, server)
  --concurrency <n>       Number of concurrent requests (default: 100000)
  --logs-per-request <n>  Logs per request (default: 3)
  --duration <sec>        Test duration in seconds (default: 30)
  --rate-limit <n>        Rate limit tokens per interval (default: 0 = disabled)
  --rate-interval <ms>    Rate limit interval ms (default: 1000)
  --throttle <n>          Max logs per second for throttle (default: 0 = disabled)
  --sample-rate <n>       Sample rate 0-1 (default: undefined = disabled)
  --transport <type>      Transport type: console, file, http, none (default: none)
  --http-url <url>        HTTP transport URL (default: http://localhost:9999/logs)
  --batch-size <n>        HttpBatchStream batch size (default: 500)
  --flush-interval <ms>   HttpBatchStream flush interval (default: 200)
  --max-queue <n>         HttpBatchStream max queue size (default: 50000)
  --reporter <name>       Reporter: console, html, json (default: console)
  --output <path>         Output file path for html/json reporters
  --server-port <n>       Port for server scenario (default: 3000)
  --help                  Show this help

Examples:
  npx tsx packages/logger/bench/index.ts
  npx tsx packages/logger/bench/index.ts --scenario concurrent --concurrency 50000
  npx tsx packages/logger/bench/index.ts --scenario server --server-port 3000
`;

export function parseArgs(): BenchConfig {
  const args = process.argv.slice(2);

  if (args.includes("--help")) {
    console.log(HELP);
    process.exit(0);
  }

  const get = (flag: string, def: string): string => {
    const idx = args.indexOf(flag);
    return idx !== -1 && idx + 1 < args.length ? args[idx + 1] : def;
  };

  return {
    scenario: get("--scenario", "throughput"),
    concurrency: parseInt(get("--concurrency", "100000"), 10),
    logsPerRequest: parseInt(get("--logs-per-request", "3"), 10),
    duration: parseInt(get("--duration", "30"), 10),
    rateLimitTokens: parseInt(get("--rate-limit", "0"), 10),
    rateLimitInterval: parseInt(get("--rate-interval", "1000"), 10),
    throttleMax: parseInt(get("--throttle", "0"), 10),
    sampleRate: parseFloat(get("--sample-rate", "-1")),
    transportType: get("--transport", "none") as BenchConfig["transportType"],
    httpUrl: get("--http-url", "http://localhost:9999/logs"),
    batchSize: parseInt(get("--batch-size", "500"), 10),
    flushIntervalMs: parseInt(get("--flush-interval", "200"), 10),
    maxQueueSize: parseInt(get("--max-queue", "50000"), 10),
    reporter: get("--reporter", "console"),
    output: get("--output", ""),
    serverPort: parseInt(get("--server-port", "3000"), 10),
  };
}

export function describeConfig(config: BenchConfig): string {
  return [
    `Scenario:       ${config.scenario}`,
    `Concurrency:    ${config.concurrency.toLocaleString()}`,
    `Logs/request:   ${config.logsPerRequest}`,
    `Duration:       ${config.duration}s`,
    `Rate limit:     ${config.rateLimitTokens > 0 ? `${config.rateLimitTokens}/interval` : "disabled"}`,
    `Throttle:       ${config.throttleMax > 0 ? `${config.throttleMax}/sec` : "disabled"}`,
    `Sample rate:    ${config.sampleRate >= 0 ? config.sampleRate : "disabled"}`,
    `Transport:      ${config.transportType}`,
    `Reporter:       ${config.reporter}`,
  ].join("\n");
}
