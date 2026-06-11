import { createLogger } from "@vaibhav/logger";

const logger = createLogger({ serviceName: "web", level: "debug" });

logger.info("Web app server component rendered");

export default function Home() {
  return (
    <main>
      <h1>SaaS Packages Monorepo</h1>
      <p>
        Built with Turborepo + pnpm. Logger powered by Pino.
        <br />
        Check server logs for structured JSON output.
      </p>
      <pre
        style={{
          background: "#f5f5f5",
          padding: "1rem",
          borderRadius: "4px",
          fontSize: "0.8rem",
          marginTop: "1rem",
        }}
      >
        {`// Each log entry includes:
{
  "level": "info",
  "time": "2025-01-01T00:00:00.000Z",
  "service": "web",
  "environment": "development",
  "msg": "Web app server component rendered"
}`}
      </pre>
    </main>
  );
}
