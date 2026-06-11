import { logInfo, logError } from "@vaibhav/logger";

export interface AuthConfig {
  apiKey: string;
  baseUrl?: string;
  tokenExpiryMs?: number;
}

export interface AuthSession {
  userId: string;
  token: string;
  expiresAt: number;
}

let authConfig: AuthConfig | null = null;

export function initAuth(config: AuthConfig): void {
  authConfig = config;
  logInfo("Auth initialized", { baseUrl: config.baseUrl });
}

export function createSession(userId: string): AuthSession {
  if (!authConfig) {
    throw new Error("Auth not initialized. Call initAuth() first.");
  }

  const session: AuthSession = {
    userId,
    token: `tok_${Buffer.from(userId).toString("base64")}_${Date.now()}`,
    expiresAt: Date.now() + (authConfig.tokenExpiryMs ?? 3600000),
  };

  logInfo("Session created", { userId });
  return session;
}

export function validateSession(session: AuthSession): boolean {
  try {
    const isValid = Date.now() < session.expiresAt;
    if (!isValid) {
      logWarn("Session expired", { userId: session.userId });
    }
    return isValid;
  } catch (error) {
    logError("Session validation failed", error instanceof Error ? error : new Error(String(error)));
    return false;
  }
}

function logWarn(message: string, context?: Record<string, unknown>): void {
  logInfo(`[WARN] ${message}`, context);
}
