import fs from "fs";
import path from "path";
import type { ReporterModule, ScenarioResult } from "../types";
import type { BenchConfig } from "../types";

function generateHtml(results: ScenarioResult[], config: BenchConfig): string {
  const json = JSON.stringify(
    results.map((r) => ({
      name: r.name,
      config: r.config,
      durationMs: r.durationMs,
      metrics: r.metrics,
      memory: r.memory,
      throughput: r.throughput,
      memoryHistory: r.memoryHistory || [],
      bufferHistory: r.bufferHistory || [],
      errors: r.errors || [],
    })),
  );

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Logger Load Test Report</title>
<script src="https://cdn.jsdelivr.net/npm/chart.js@4"></script>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
         background: #0f172a; color: #e2e8f0; padding: 24px; }
  h1 { font-size: 1.5rem; margin-bottom: 8px; }
  .subtitle { color: #94a3b8; margin-bottom: 24px; font-size: 0.875rem; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; margin-bottom: 24px; }
  .card { background: #1e293b; border-radius: 8px; padding: 16px; }
  .card h3 { font-size: 0.75rem; text-transform: uppercase; color: #64748b; margin-bottom: 4px; }
  .card .value { font-size: 1.5rem; font-weight: 700; }
  .card .value.warn { color: #f59e0b; }
  .card .value.err { color: #ef4444; }
  .card .value.ok { color: #22c55e; }
  .chart-container { background: #1e293b; border-radius: 8px; padding: 16px; margin-bottom: 16px; }
  .chart-container h3 { margin-bottom: 12px; }
  table { width: 100%; border-collapse: collapse; margin-top: 16px; }
  th, td { text-align: left; padding: 8px 12px; border-bottom: 1px solid #334155; font-size: 0.875rem; }
  th { color: #64748b; text-transform: uppercase; font-size: 0.75rem; }
  .warn-badge { color: #f59e0b; font-size: 0.75rem; }
</style>
</head>
<body>
<div id="app"></div>
<script>
  const DATA = ${json};

  function metricClass(val, warn, err) {
    if (val >= err) return 'err';
    if (val >= warn) return 'warn';
    return 'ok';
  }

  function render() {
    const app = document.getElementById('app');
    let html = '<h1>Logger Load Test Report</h1>';
    html += '<p class="subtitle">' + new Date().toISOString() + '</p>';
    html += '<div class="grid">';

    for (const r of DATA) {
      const tc = r.metrics.totalWritten;
      html += '<div class="card"><h3>Total Written</h3>';
      html += '<div class="value ' + metricClass(r.metrics.totalDropped / (tc || 1), 0.05, 0.1) + '">'
           + tc.toLocaleString() + '</div></div>';
      html += '<div class="card"><h3>Throughput</h3>';
      html += '<div class="value">' + Math.round(r.throughput).toLocaleString() + ' logs/s</div></div>';
      html += '<div class="card"><h3>Duration</h3>';
      html += '<div class="value">' + (r.durationMs / 1000).toFixed(2) + 's</div></div>';
      html += '<div class="card"><h3>Dropped</h3>';
      html += '<div class="value ' + metricClass(r.metrics.totalDropped, 1000, 10000) + '">'
           + r.metrics.totalDropped.toLocaleString() + '</div></div>';
      html += '<div class="card"><h3>Rate Limited</h3>';
      html += '<div class="value">' + r.metrics.totalRateLimited.toLocaleString() + '</div></div>';
      html += '<div class="card"><h3>Buffer Size</h3>';
      html += '<div class="value ' + (r.metrics.bufferSize > 0 ? 'warn' : 'ok') + '">'
           + r.metrics.bufferSize.toLocaleString() + '</div></div>';
      html += '<div class="card"><h3>RSS</h3>';
      html += '<div class="value">' + r.memory.rssMB.toFixed(1) + ' MB</div></div>';
      html += '<div class="card"><h3>Heap Used</h3>';
      html += '<div class="value">' + r.memory.heapUsedMB.toFixed(1) + ' MB</div></div>';
    }

    html += '</div>';

    for (const r of DATA) {
      if (r.errors && r.errors.length) {
        html += '<div class="card" style="border-left: 3px solid #ef4444; margin-bottom: 16px;">';
        html += '<h3 style="color: #ef4444;">Warnings for ' + r.name + '</h3>';
        for (const e of r.errors) html += '<p style="font-size:0.875rem">' + e + '</p>';
        html += '</div>';
      }
    }

    html += '<div class="chart-container"><h3>Memory Over Time</h3>';
    html += '<canvas id="memChart" height="200"></canvas></div>';
    html += '<div class="chart-container"><h3>Buffer Size Over Time</h3>';
    html += '<canvas id="bufChart" height="200"></canvas></div>';

    html += '<h3 style="margin-top: 24px; margin-bottom: 8px;">Metrics Detail</h3>';
    html += '<table><tr><th>Scenario</th><th>Written</th><th>Dropped</th><th>Rate Limited</th>'
         + '<th>Errors</th><th>Buffer</th><th>Throughput</th><th>Duration</th><th>RSS</th></tr>';
    for (const r of DATA) {
      html += '<tr><td>' + r.name + '</td>'
           + '<td>' + r.metrics.totalWritten.toLocaleString() + '</td>'
           + '<td>' + r.metrics.totalDropped.toLocaleString() + '</td>'
           + '<td>' + r.metrics.totalRateLimited.toLocaleString() + '</td>'
           + '<td>' + r.metrics.totalErrors.toLocaleString() + '</td>'
           + '<td>' + r.metrics.bufferSize.toLocaleString() + '</td>'
           + '<td>' + Math.round(r.throughput).toLocaleString() + '/s</td>'
           + '<td>' + (r.durationMs / 1000).toFixed(2) + 's</td>'
           + '<td>' + r.memory.rssMB.toFixed(1) + 'MB</td></tr>';
    }
    html += '</table>';

    app.innerHTML = html;
    drawCharts(DATA);
  }

  function drawCharts(data) {
    // Memory chart
    const memDatasets = [];
    const memLabels = new Set();
    for (const r of data) {
      if (!r.memoryHistory || !r.memoryHistory.length) continue;
      for (const p of r.memoryHistory) memLabels.add(p.timeSec);
    }
    const sortedMemLabels = Array.from(memLabels).sort((a, b) => a - b);

    for (const r of data) {
      if (!r.memoryHistory || !r.memoryHistory.length) continue;
      const map = new Map(r.memoryHistory.map(p => [p.timeSec, p]));
      memDatasets.push({
        label: r.name + ' (RSS)',
        data: sortedMemLabels.map(t => (map.get(t) || {}).rssMB ?? null),
        borderColor: '#' + Math.floor(Math.random()*16777215).toString(16),
        tension: 0.3,
        fill: false,
      });
    }

    if (memDatasets.length) {
      new Chart(document.getElementById('memChart'), {
        type: 'line',
        data: { labels: sortedMemLabels, datasets: memDatasets },
        options: {
          responsive: true,
          plugins: { legend: { labels: { color: '#94a3b8' } } },
          scales: {
            x: { title: { display: true, text: 'Time (s)', color: '#94a3b8' },
                 ticks: { color: '#64748b' }, grid: { color: '#334155' } },
            y: { title: { display: true, text: 'MB', color: '#94a3b8' },
                 ticks: { color: '#64748b' }, grid: { color: '#334155' } },
          },
        },
      });
    }

    // Buffer chart
    const bufDatasets = [];
    const bufLabels = new Set();
    for (const r of data) {
      if (!r.bufferHistory || !r.bufferHistory.length) continue;
      for (const p of r.bufferHistory) bufLabels.add(p.timeSec);
    }
    const sortedBufLabels = Array.from(bufLabels).sort((a, b) => a - b);

    for (const r of data) {
      if (!r.bufferHistory || !r.bufferHistory.length) continue;
      const map = new Map(r.bufferHistory.map(p => [p.timeSec, p]));
      bufDatasets.push({
        label: r.name,
        data: sortedBufLabels.map(t => (map.get(t) || {}).size ?? null),
        borderColor: '#' + Math.floor(Math.random()*16777215).toString(16),
        backgroundColor: 'rgba(148,163,184,0.1)',
        tension: 0.3,
        fill: true,
      });
    }

    if (bufDatasets.length) {
      new Chart(document.getElementById('bufChart'), {
        type: 'line',
        data: { labels: sortedBufLabels, datasets: bufDatasets },
        options: {
          responsive: true,
          plugins: { legend: { labels: { color: '#94a3b8' } } },
          scales: {
            x: { title: { display: true, text: 'Time (s)', color: '#94a3b8' },
                 ticks: { color: '#64748b' }, grid: { color: '#334155' } },
            y: { title: { display: true, text: 'Queue Size', color: '#94a3b8' },
                 ticks: { color: '#64748b' }, grid: { color: '#334155' } },
          },
        },
      });
    }
  }

  render();
</script>
</body>
</html>`;
}

const htmlReporter: ReporterModule = {
  name: "html",

  async write(results: ScenarioResult[], config: BenchConfig): Promise<void> {
    const html = generateHtml(results, config);
    const outPath = config.output || `bench/report-${Date.now()}.html`;
    const resolved = path.resolve(outPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.writeFileSync(resolved, html, "utf-8");
    console.log(`\n  HTML report written to: ${resolved}\n`);
  },
};

export default htmlReporter;
