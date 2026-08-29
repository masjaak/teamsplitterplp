import { isAdminSessionError } from "./admin-session-error";

export type AdminRuntimeState =
  | "valid"
  | "checking"
  | "revalidating"
  | "expired"
  | "transient"
  | "unexpected";

export type AdminRuntimeFacts = {
  session: "missing" | "present" | "expired";
  access: "unknown" | "valid" | "invalid";
  connection: "connected" | "reconnecting" | "offline";
  error: "none" | "network" | "session" | "unexpected";
  hasRendered: boolean;
};

export function classifyAdminRuntimeState(input: AdminRuntimeFacts): AdminRuntimeState {
  if (input.error === "unexpected") return "unexpected";
  if (input.session !== "present" || input.access === "invalid" || input.error === "session") {
    return "expired";
  }
  if (input.error === "network" || input.connection !== "connected") return "transient";
  if (input.access === "unknown") return input.hasRendered ? "revalidating" : "checking";
  return "valid";
}

export type AdminErrorKind = "session_expired" | "transient" | "unexpected";

function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (!error || typeof error !== "object") return "";
  const value = error as { name?: unknown; message?: unknown; data?: unknown };
  return [value.name, value.message, value.data]
    .filter((part): part is string => typeof part === "string")
    .join(" ");
}

export function isTransientAdminError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const value = error as { name?: unknown; message?: unknown };
  const name = typeof value.name === "string" ? value.name : "";
  const message = errorText(error);
  return (
    name === "AbortError" ||
    name === "NetworkError" ||
    /failed to fetch|network|websocket|socket|connection (?:lost|closed|reset)|disconnected|timeout|timed out|temporarily unavailable|\b(?:502|503|504)\b/i.test(
      message,
    )
  );
}

export function classifyAdminError(error: unknown, online = true): AdminErrorKind {
  if (isAdminSessionError(error)) return "session_expired";
  if (!online || isTransientAdminError(error)) return "transient";
  return "unexpected";
}

function redact(value: string): string {
  return value
    .replace(
      /(adminToken|admin_token|authorization|cookie|password|secret|token)\s*[:=]\s*[^\s,;}]+/gi,
      "$1=[REDACTED]",
    )
    .replace(
      /(["'](?:adminToken|admin_token|authorization|cookie|password|secret|token)["']\s*:\s*["'])[^"']+/gi,
      "$1[REDACTED]",
    )
    .slice(0, 8_000);
}

function serializeCause(
  cause: unknown,
): { name: string; message: string; stack?: string } | undefined {
  if (cause == null) return undefined;
  if (cause instanceof Error) {
    return {
      name: redact(cause.name),
      message: redact(cause.message),
      ...(cause.stack ? { stack: redact(cause.stack) } : {}),
    };
  }
  if (typeof cause === "object") {
    const value = cause as { name?: unknown; message?: unknown };
    return {
      name: typeof value.name === "string" ? redact(value.name) : "UnknownCause",
      message: typeof value.message === "string" ? redact(value.message) : "[unavailable]",
    };
  }
  return { name: "UnknownCause", message: redact(String(cause)) };
}

function serializeError(error: unknown) {
  if (error instanceof Error) {
    const cause = serializeCause(error.cause);
    return {
      name: redact(error.name),
      message: redact(error.message),
      ...(error.stack ? { stack: redact(error.stack) } : {}),
      ...(cause ? { cause } : {}),
    };
  }
  return {
    name: "NonErrorThrown",
    message: redact(errorText(error) || String(error)),
  };
}

export function buildRouteErrorDiagnostics(input: {
  error: unknown;
  componentStack?: string;
  pathname?: string;
  visibilityState?: string;
  online?: boolean;
  adminSessionPresent?: boolean;
  adminSessionValid?: boolean;
  actionContext?: string;
}) {
  const build = import.meta.env?.VITE_BUILD_SHA;
  return {
    error: serializeError(input.error),
    route: {
      pathname:
        input.pathname ?? (typeof window !== "undefined" ? window.location.pathname : "[server]"),
    },
    runtime: {
      visibilityState:
        input.visibilityState ??
        (typeof document !== "undefined" ? document.visibilityState : "[server]"),
      online: input.online ?? (typeof navigator !== "undefined" ? navigator.onLine : true),
      adminSessionPresent: input.adminSessionPresent ?? false,
      adminSessionValid: input.adminSessionValid ?? false,
    },
    ...(typeof build === "string" && build ? { build } : {}),
    ...(input.actionContext ? { actionContext: redact(input.actionContext) } : {}),
    ...(input.componentStack ? { componentStack: redact(input.componentStack) } : {}),
  };
}

let lastAdminActionContext: string | undefined;

export function recordAdminActionContext(action: string) {
  lastAdminActionContext = action;
}

export function getLastAdminActionContext() {
  return lastAdminActionContext;
}

const ADMIN_SESSION_STORAGE_KEY = "plp-admin-session-v1";

export function clearStoredAdminSession() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
  } catch {
    // Storage can be unavailable in private browsing or a locked-down iframe.
  }
}

export function getAdminSessionState(): { present: boolean; valid: boolean } {
  if (typeof window === "undefined") return { present: false, valid: false };
  try {
    const raw = window.sessionStorage.getItem(ADMIN_SESSION_STORAGE_KEY);
    if (!raw) return { present: false, valid: false };
    const parsed = JSON.parse(raw) as { token?: unknown; expiresAt?: unknown };
    return {
      present: true,
      valid:
        typeof parsed.token === "string" &&
        parsed.token.length >= 16 &&
        typeof parsed.expiresAt === "number" &&
        Number.isFinite(parsed.expiresAt) &&
        parsed.expiresAt > Date.now(),
    };
  } catch {
    return { present: true, valid: false };
  }
}
