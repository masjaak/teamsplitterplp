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
  | { state: "terminal_error" };

export function resolveSessionGateState(input: SessionGateInput): SessionGateState {
  if (!input.clerkLoaded || input.sessionStatus === undefined) {
    return { state: "waiting_for_clerk" };
  }
  if (input.sessionStatus === null) return { state: "signed_out" };
  if (input.sessionStatus === "pending" || input.task) {
    return { state: "session_task_pending", task: input.task ?? "unknown" };
  }
  if (input.sessionStatus === "active") return { state: "session_ready" };
  return { state: "terminal_error" };
}
