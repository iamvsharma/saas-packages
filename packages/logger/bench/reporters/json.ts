import fs from "fs";
import path from "path";
import type { ReporterModule, ScenarioResult } from "../types";
import type { BenchConfig } from "../types";

const jsonReporter: ReporterModule = {
  name: "json",

  async write(results: ScenarioResult[], config: BenchConfig): Promise<void> {
    const outPath = config.output || `bench/results-${Date.now()}.json`;
    const resolved = path.resolve(outPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    const payload = JSON.stringify(
      {
        timestamp: new Date().toISOString(),
        config,
        results,
      },
      null,
      2,
    );
    fs.writeFileSync(resolved, payload, "utf-8");
    console.log(`\n  JSON results written to: ${resolved}\n`);
  },
};

export default jsonReporter;
