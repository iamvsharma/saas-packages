import type { LoggerMetrics } from "@logger-types/index";

export class MetricsCollector {
  private written = 0;
  private dropped = 0;
  private errors = 0;
  private rateLimited = 0;
  private _currentLevel = "info";

  incrementWritten(): void {
    this.written++;
  }

  incrementDropped(): void {
    this.dropped++;
  }

  incrementErrors(): void {
    this.errors++;
  }

  incrementRateLimited(): void {
    this.rateLimited++;
  }

  setCurrentLevel(level: string): void {
    this._currentLevel = level;
  }

  snapshot(): LoggerMetrics {
    return {
      totalWritten: this.written,
      totalDropped: this.dropped,
      totalErrors: this.errors,
      totalRateLimited: this.rateLimited,
      bufferSize: 0,
      currentLevel: this._currentLevel,
    };
  }

  reset(): void {
    this.written = 0;
    this.dropped = 0;
    this.errors = 0;
    this.rateLimited = 0;
  }
}
