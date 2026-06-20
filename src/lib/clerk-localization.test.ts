import { describe, expect, it } from "vitest";
import { plpClerkLocalization } from "./clerk-localization";

// The Clerk prebuilt <SignIn> identifier field label is driven by which
// sign-in identifiers are enabled on the Clerk DASHBOARD:
//   - email only           → key `formFieldLabel__emailAddress`
//   - email + username     → key `formFieldLabel__emailAddress_username`
//
// We localize BOTH keys so the label is always truthful in Indonesian
// regardless of dashboard state:
//   - if only email is enabled → shows "Email" (not misleading)
//   - the moment username is enabled on the dashboard → automatically
//     shows "Email atau Username" with no further code change.
//
// This test documents that contract so a future edit can't silently
// set a misleading combined-label while username sign-in is off.
describe("plpClerkLocalization", () => {
  it("email-only label stays honest (Indonesian, no username claim)", () => {
    expect(plpClerkLocalization.formFieldLabel__emailAddress).toBe("Email");
    expect(
      plpClerkLocalization.formFieldLabel__emailAddress,
    ).not.toMatch(/username/i);
  });

  it("combined label reads 'Email atau Username' (shown only when username enabled)", () => {
    expect(plpClerkLocalization.formFieldLabel__emailAddress_username).toBe(
      "Email atau Username",
    );
  });

  it("combined placeholder guides the user clearly", () => {
    expect(
      plpClerkLocalization.formFieldInputPlaceholder__emailAddress_username,
    ).toBe("Masukkan email atau username");
  });

  it("email-only placeholder is Indonesian + does not promise username", () => {
    expect(
      plpClerkLocalization.formFieldInputPlaceholder__emailAddress,
    ).toBe("Masukkan email");
  });

  it("is a plain serialisable object (safe to pass to ClerkProvider)", () => {
    expect(typeof plpClerkLocalization).toBe("object");
    expect(plpClerkLocalization).not.toBeNull();
    // No functions — pure localization data.
    for (const value of Object.values(plpClerkLocalization)) {
      expect(typeof value).toBe("string");
    }
  });
});
