export type SupportedSessionTask = "reset-password" | "setup-mfa" | "choose-organization";

type SessionGateInput = {
  clerkLoaded: boolean;
  sessionStatus: string | null | undefined;
  task: SupportedSessionTask | undefined;
};

export type SessionGateState =
  | { state: "waiting_for_clerk" }
  | { state: "signed_out" }
  | { state: "session_task_pending"; task: SupportedSessionTask | "unknown" }
  | { state: "session_ready" }
  | { state: "session_ended" }
  | { state: "terminal_error" };

// Clerk SessionStatus values for a session that can no longer be used (Pen K88uIj "Sesimu berakhir.").
const ENDED_SESSION_STATUSES = new Set([
  "expired",
  "ended",
  "revoked",
  "removed",
  "abandoned",
  "replaced",
]);

export function resolveSessionGateState(input: SessionGateInput): SessionGateState {
  if (!input.clerkLoaded || input.sessionStatus === undefined) {
    return { state: "waiting_for_clerk" };
  }
  if (input.sessionStatus === null) return { state: "signed_out" };
  if (input.sessionStatus === "pending" || input.task) {
    return { state: "session_task_pending", task: input.task ?? "unknown" };
  }
  if (input.sessionStatus === "active") return { state: "session_ready" };
  if (ENDED_SESSION_STATUSES.has(input.sessionStatus)) return { state: "session_ended" };
  return { state: "terminal_error" };
}
