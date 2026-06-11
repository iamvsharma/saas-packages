import type { ReporterModule, ScenarioResult } from "../types";
import { formatDuration, formatThroughput } from "../utils/metrics";

const LINE = "─".repeat(60);

const consoleReporter: ReporterModule = {
  name: "console",

  async write(results: ScenarioResult[]): Promise<void> {
    for (const result of results) {
      console.log("\n" + LINE);
      console.log(`  Scenario: ${result.name}`);
      console.log(LINE);

      const p = (label: string, val: string) =>
        console.log(`  ${label.padEnd(22)} ${val}`);

      p("Duration", formatDuration(result.durationMs));
      p("Throughput", formatThroughput(result.metrics.totalWritten, result.durationMs));

      console.log("");
      p("Total written", result.metrics.totalWritten.toLocaleString());
      p("Total dropped", result.metrics.totalDropped.toLocaleString());
      p("Rate limited", result.metrics.totalRateLimited.toLocaleString());
      p("Errors", result.metrics.totalErrors.toLocaleString());
      p("Buffer size", result.metrics.bufferSize.toLocaleString());
      p("Current level", result.metrics.currentLevel);

      console.log("");
      p("RSS", `${result.memory.rssMB.toFixed(1)} MB`);
      p("Heap used", `${result.memory.heapUsedMB.toFixed(1)} MB`);
      p("Heap total", `${result.memory.heapTotalMB.toFixed(1)} MB`);
      p("External", `${result.memory.externalMB.toFixed(1)} MB`);

      if (result.memoryHistory && result.memoryHistory.length > 1) {
        const first = result.memoryHistory[0];
        const last = result.memoryHistory[result.memoryHistory.length - 1];
        const rssGrowth = last.rssMB - first.rssMB;
        const heapGrowth = last.heapUsedMB - first.heapUsedMB;
        console.log("");
        p("RSS growth", `${rssGrowth.toFixed(1)} MB`);
        p("Heap growth", `${heapGrowth.toFixed(1)} MB`);
      }

      if (result.bufferHistory && result.bufferHistory.length > 0) {
        const maxBuf = result.bufferHistory.reduce((m, b) => Math.max(m, b.size), 0);
        console.log("");
        p("Max buffer", maxBuf.toLocaleString());
      }

      if (result.errors && result.errors.length > 0) {
        console.log("");
        console.log("  WARNINGS:");
        for (const err of result.errors) {
          console.log(`    ⚠  ${err}`);
        }
      }

      console.log(LINE + "\n");
    }
  },
};

export default consoleReporter;
