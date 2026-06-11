import { parseArgs, describeConfig } from "./utils/env";
import { takeMemorySnapshot, formatDuration } from "./utils/metrics";
import type { ScenarioModule, ReporterModule } from "./types";

const SCENARIO_REGISTRY = new Map<string, () => Promise<ScenarioModule>>();
const REPORTER_REGISTRY = new Map<string, () => Promise<ReporterModule>>();

function registerScenario(name: string, loader: () => Promise<ScenarioModule>): void {
  SCENARIO_REGISTRY.set(name, loader);
}

function registerReporter(name: string, loader: () => Promise<ReporterModule>): void {
  REPORTER_REGISTRY.set(name, loader);
}

registerScenario("throughput", () => import("./scenarios/throughput").then((m) => m.default));
registerScenario("concurrent", () => import("./scenarios/concurrent").then((m) => m.default));
registerScenario("http-drain", () => import("./scenarios/http-drain").then((m) => m.default));
registerScenario("memory", () => import("./scenarios/memory").then((m) => m.default));
registerScenario("server", () => import("./runners/server").then((m) => m.default));

registerReporter("console", () => import("./reporters/console").then((m) => m.default));
registerReporter("html", () => import("./reporters/html").then((m) => m.default));
registerReporter("json", () => import("./reporters/json").then((m) => m.default));

async function main() {
  const config = parseArgs();

  console.log("\n" + "=".repeat(60));
  console.log("  Logger Load Test");
  console.log("=".repeat(60));
  console.log(describeConfig(config));
  console.log("=".repeat(60) + "\n");

  if (!SCENARIO_REGISTRY.has(config.scenario)) {
    console.error(`Unknown scenario: "${config.scenario}"`);
    console.error(`Available: ${Array.from(SCENARIO_REGISTRY.keys()).join(", ")}`);
    process.exit(1);
  }

  const memBefore = takeMemorySnapshot();
  const totalStart = Date.now();

  const loadScenario = SCENARIO_REGISTRY.get(config.scenario)!;
  const scenario = await loadScenario();

  console.log(`Running scenario: ${scenario.name} — ${scenario.description}\n`);

  const result = await scenario.run(config);

  const totalElapsed = Date.now() - totalStart;
  const memAfter = takeMemorySnapshot();

  console.log(`Scenario completed in ${formatDuration(totalElapsed)}\n`);

  const reporterName = config.reporter;
  if (!REPORTER_REGISTRY.has(reporterName)) {
    console.error(`Unknown reporter: "${reporterName}"`);
    console.error(`Available: ${Array.from(REPORTER_REGISTRY.keys()).join(", ")}`);
    process.exit(1);
  }

  const loadReporter = REPORTER_REGISTRY.get(reporterName)!;
  const reporter = await loadReporter();

  const results = [result];
  await reporter.write(results, config);

  const rssDelta = memAfter.rssMB - memBefore.rssMB;
  console.log(`  Total time:         ${formatDuration(totalElapsed)}`);
  console.log(`  Memory (RSS delta): ${rssDelta > 0 ? "+" : ""}${rssDelta.toFixed(1)} MB\n`);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
