import { describe, expect, it } from "vitest";

import { resolveSessionGateState } from "./auth-session-lifecycle";
import { rootApplicationSource } from "./__tests__/root-source";

const rootSource = rootApplicationSource;

// Clerk session gate transition table:
// waiting_for_clerk -> signed_out | session_task_pending | session_ready
// session_task_pending --task_completed--> session_ready
// expired | ended | revoked | removed | abandoned | replaced -> session_ended (sign in again)
// any other status -> terminal_error
// Side effects remain Clerk-owned: the matching prebuilt task component resolves the task.
describe("email signup session gate", () => {
  it("keeps unresolved Clerk state visible instead of treating it as signed out", () => {
    expect(
      resolveSessionGateState({ clerkLoaded: false, sessionStatus: undefined, task: undefined }),
    ).toEqual({ state: "waiting_for_clerk" });
  });

  it("classifies a genuinely absent session as signed out", () => {
    expect(
      resolveSessionGateState({ clerkLoaded: true, sessionStatus: null, task: undefined }),
    ).toEqual({ state: "signed_out" });
  });

  it.each(["reset-password", "setup-mfa", "choose-organization"] as const)(
    "keeps pending task %s inside a controlled completion state",
    (task) => {
      expect(
        resolveSessionGateState({ clerkLoaded: true, sessionStatus: "pending", task }),
      ).toEqual({ state: "session_task_pending", task });
    },
  );

  it("does not let an ambiguous pending session enter the member app", () => {
    expect(
      resolveSessionGateState({ clerkLoaded: true, sessionStatus: "pending", task: undefined }),
    ).toEqual({ state: "session_task_pending", task: "unknown" });
  });

  it.each(["expired", "ended", "revoked", "removed", "abandoned", "replaced"])(
    "classifies a %s Clerk session as ended, never as active",
    (sessionStatus) => {
      expect(
        resolveSessionGateState({ clerkLoaded: true, sessionStatus, task: undefined }),
      ).toEqual({ state: "session_ended" });
    },
  );

  it("keeps unknown session statuses on the terminal screen", () => {
    expect(
      resolveSessionGateState({ clerkLoaded: true, sessionStatus: "mystery", task: undefined }),
    ).toEqual({ state: "terminal_error" });
  });

  it("allows only an active session to continue to Convex and Profile resolution", () => {
    expect(
      resolveSessionGateState({ clerkLoaded: true, sessionStatus: "active", task: undefined }),
    ).toEqual({ state: "session_ready" });
  });
});

describe("signup activation and navigation ownership", () => {
  it("does not classify Clerk pending sessions as signed out", () => {
    expect(rootSource).toContain("treatPendingAsSignedOut={false}");
  });

  it("renders every installed Clerk session task before Convex/Profile work", () => {
    expect(rootSource).toContain("useSession");
    expect(rootSource).toContain("TaskResetPassword");
    expect(rootSource).toContain("TaskSetupMFA");
    expect(rootSource).toContain("TaskChooseOrganization");
    expect(rootSource).toContain("<PendingSessionGate>");
  });

  it("keeps prebuilt SignUp mounted as the sole signup activation and redirect owner", () => {
    expect(rootSource).toContain("<AuthPage");
    expect(rootSource).not.toContain("function SignedInAuthPageRedirect");
    expect(rootSource).not.toContain("<SignedInAuthPageRedirect");
    expect(rootSource).toContain("<SignUp");
    expect(rootSource).toContain("signUpRedirect={authRedirectUrls.signUp.fallbackRedirectUrl}");
    expect(rootSource).toContain("fallbackRedirectUrl={signUpRedirect}");
  });

  it("preserves the existing-session redirect without competing after signup starts", () => {
    expect(rootSource).toContain("initiallySignedIn={Boolean(isSignedIn)}");
    expect(rootSource).toContain("const initiallyActive = useRef(initiallySignedIn).current");
    expect(rootSource).toContain("<ExistingSessionRedirect");
  });

  it("preserves SPA replacement and avoids speculative auth cleanup", () => {
    expect(rootSource).not.toContain("document.cookie");
    expect(rootSource).not.toContain("localStorage.clear");
    expect(rootSource).not.toContain("sessionStorage.clear");
    expect(rootSource).not.toContain("caches.delete");
    expect(rootSource).not.toContain("serviceWorker.getRegistrations");
  });
});
