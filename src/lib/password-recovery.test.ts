import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  getRecoveryErrorMessage,
  getResendSeconds,
  normalizeRecoveryEmail,
  transitionPasswordRecovery,
  type PasswordRecoveryEvent,
  type PasswordRecoveryStep,
} from "./password-recovery";

const componentSource = readFileSync(
  new URL("../components/auth/PasswordRecovery.tsx", import.meta.url),
  "utf8",
);
const rootSource = readFileSync(new URL("../routes/__root.tsx", import.meta.url), "utf8");

describe("password recovery state machine", () => {
  const transitions: Array<{
    from: PasswordRecoveryStep;
    event: PasswordRecoveryEvent;
    to: PasswordRecoveryStep;
  }> = [
    { from: "email", event: "code_sent", to: "code" },
    { from: "code", event: "code_verified", to: "password" },
    { from: "password", event: "password_saved", to: "success" },
    { from: "code", event: "change_email", to: "email" },
    { from: "password", event: "change_email", to: "email" },
    { from: "success", event: "restart", to: "email" },
  ];

  it.each(transitions)("moves $from + $event to $to", ({ from, event, to }) => {
    expect(transitionPasswordRecovery(from, event)).toBe(to);
  });

  it("rejects invalid transitions explicitly", () => {
    expect(() => transitionPasswordRecovery("email", "password_saved")).toThrow(
      "Invalid password recovery transition",
    );
    expect(() => transitionPasswordRecovery("success", "code_verified")).toThrow(
      "Invalid password recovery transition",
    );
  });
});

describe("password recovery input and errors", () => {
  it("trims and lowercases the reset email", () => {
    expect(normalizeRecoveryEmail("  Member@Example.COM ")).toBe("member@example.com");
  });

  it("keeps account lookup copy generic", () => {
    expect(getRecoveryErrorMessage("form_identifier_not_found", "send")).toBeNull();
    expect(getRecoveryErrorMessage("form_identifier_exists", "send")).toBeNull();
  });

  it("maps code, expiry, rate-limit, and password errors without raw provider text", () => {
    expect(getRecoveryErrorMessage("form_code_incorrect", "verify")).toContain(
      "Kode verifikasi belum benar",
    );
    expect(getRecoveryErrorMessage("verification_expired", "verify")).toContain("kedaluwarsa");
    expect(getRecoveryErrorMessage("too_many_requests", "resend")).toContain(
      "Terlalu banyak percobaan",
    );
    expect(getRecoveryErrorMessage("form_password_pwned", "password")).toContain(
      "aturan keamanan",
    );
    expect(getRecoveryErrorMessage("private_raw_provider_message", "password")).not.toContain(
      "private_raw_provider_message",
    );
  });

  it("derives a stable resend countdown from a deadline", () => {
    expect(getResendSeconds(40_000, 10_001)).toBe(30);
    expect(getResendSeconds(40_000, 39_999)).toBe(1);
    expect(getResendSeconds(40_000, 40_000)).toBe(0);
  });
});

describe("password recovery UI contract", () => {
  it("uses the installed Clerk Future API and never Convex for password data", () => {
    expect(componentSource).toContain("useSignIn");
    expect(componentSource).toContain("resetPasswordEmailCode.sendCode");
    expect(componentSource).toContain("resetPasswordEmailCode.verifyCode");
    expect(componentSource).toContain("resetPasswordEmailCode.submitPassword");
    expect(componentSource).toContain("signIn.finalize");
    expect(componentSource).not.toContain("useMutation");
    expect(componentSource).not.toContain("analytics");
    expect(componentSource).not.toContain("console.");
  });

  it("provides accessible email, OTP, password, confirmation, and show/hide controls", () => {
    expect(componentSource).toContain('type="email"');
    expect(componentSource).toContain('autoComplete="email"');
    expect(componentSource).toContain('autoComplete="one-time-code"');
    expect(componentSource).toContain('inputMode="numeric"');
    expect(componentSource).toContain("Konfirmasi Password Baru");
    expect(componentSource).toContain("Tampilkan password");
    expect(componentSource).toContain("Sembunyikan password");
  });

  it("does not persist email, OTP, or password in browser storage or URLs", () => {
    expect(componentSource).not.toContain("localStorage");
    expect(componentSource).not.toContain("sessionStorage");
    expect(componentSource).not.toContain("URLSearchParams");
  });

  it("adds a keyboard-accessible recovery entry without replacing Clerk OAuth", () => {
    expect(rootSource).toContain("Lupa Password?");
    expect(rootSource).toContain("<PasswordRecovery");
    expect(rootSource).toContain("<SignIn");
    expect(rootSource).toContain("<SignUp");
  });

  it("does not apply the Clerk username DOM patch to the recovery email field", () => {
    expect(rootSource).toContain(
      "{!showPasswordRecovery && <ClerkIdentifierInputPatch />}",
    );
  });
});
