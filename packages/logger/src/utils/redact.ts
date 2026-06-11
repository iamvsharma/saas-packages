export const DEFAULT_REDACT_FIELDS = [
  "password",
  "passwd",
  "token",
  "access_token",
  "refresh_token",
  "authorization",
  "headers.authorization",
  "cookie",
  "headers.cookie",
  "secret",
  "api_key",
  "apiKey",
  "api_secret",
  "apiSecret",
  "credit_card",
  "creditCard",
  "ssn",
  "user.password",
  "body.token",
  "*.password",
  "*.token",
  "*.authorization",
  "users.*.password",
] as const;

export interface RedactNode {
  redact: boolean;
  children: Map<string, RedactNode>;
  wildcard: RedactNode | null;
}

const WILDCARD_SYMBOL = "*";

function tokenizePath(path: string): string[] {
  return path.split(".");
}

export function buildRedactTree(paths: readonly string[]): RedactNode {
  const root: RedactNode = { redact: false, children: new Map(), wildcard: null };

  for (const path of paths) {
    const parts = tokenizePath(path);
    let current = root;

    for (const part of parts) {
      if (part === WILDCARD_SYMBOL) {
        if (!current.wildcard) {
          current.wildcard = { redact: false, children: new Map(), wildcard: null };
        }
        current = current.wildcard;
      } else {
        let child = current.children.get(part);
        if (!child) {
          child = { redact: false, children: new Map(), wildcard: null };
          current.children.set(part, child);
        }
        current = child;
      }
    }

    current.redact = true;
  }

  return root;
}

export function redactInPlace<T>(value: T, node: RedactNode): T {
  internalRedact(value, node);
  return value;
}

function internalRedact(value: unknown, node: RedactNode): void {
  if (value === null || value === undefined) return;

  if (Array.isArray(value)) {
    if (!node.wildcard) return;
    for (let i = 0; i < value.length; i++) {
      if (node.wildcard.redact) {
        (value as unknown[])[i] = "[REDACTED]";
      } else {
        internalRedact((value as unknown[])[i], node.wildcard);
      }
    }
    return;
  }

  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;

    for (const key of Object.keys(obj)) {
      const childNode = node.children.get(key);

      if (childNode?.redact) {
        obj[key] = "[REDACTED]";
      } else if (childNode) {
        internalRedact(obj[key], childNode);
      }

      if (node.wildcard && !childNode) {
        if (node.wildcard.redact) {
          obj[key] = "[REDACTED]";
        } else {
          internalRedact(obj[key], node.wildcard);
        }
      }
    }
  }
}
