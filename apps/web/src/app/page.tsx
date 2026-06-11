"use client";

import { useEffect } from "react";
import { initAuth, createSession, validateSession } from "@vaibhav/auth";
import { logInfo, logError } from "@vaibhav/logger";
import { initSentry, captureException } from "@vaibhav/sentry";
import { initPayment, createPayment } from "@vaibhav/payment";

export default function Home() {
  useEffect(() => {
    try {
      initAuth({
        apiKey: process.env.NEXT_PUBLIC_AUTH_API_KEY ?? "dev-key",
        baseUrl: "https://api.example.com",
      });

      initSentry({
        dsn: process.env.NEXT_PUBLIC_SENTRY_DSN ?? "https://example@sentry.io/0",
        environment: "development",
      });

      initPayment({
        provider: "stripe",
        apiKey: process.env.NEXT_PUBLIC_PAYMENT_API_KEY ?? "dev-key",
      });

      const session = createSession("user-123");
      logInfo("Session created in web app", { sessionId: session.userId });

      const isValid = validateSession(session);
      if (!isValid) {
        logError("Invalid session", new Error("Session validation failed"));
      }

      createPayment({
        amount: 2999,
        currency: "USD",
        description: "Premium Plan - Monthly",
      });
    } catch (error) {
      captureException(error instanceof Error ? error : new Error(String(error)));
    }
  }, []);

  return (
    <main>
      <h1>SaaS Packages Monorepo</h1>
      <p>All packages initialized successfully. Check the console for logs.</p>
    </main>
  );
}
