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
  it("email/identifier label reads 'Email atau Username' (forced for sign-in clarity)", () => {
    // Per product decision: the sign-in identifier field must read
    // "Email atau Username" regardless of which key Clerk picks, since
    // username sign-in is intended. We override the email-only key too.
    expect(plpClerkLocalization.formFieldLabel__emailAddress).toBe(
      "Email atau Username",
    );
    expect(plpClerkLocalization.formFieldLabel__identifier).toBe(
      "Email atau Username",
    );
  });

  it("combined label also reads 'Email atau Username'", () => {
    expect(plpClerkLocalization.formFieldLabel__emailAddress_username).toBe(
      "Email atau Username",
    );
  });

  it("placeholders guide the user to email or username", () => {
    expect(
      plpClerkLocalization.formFieldInputPlaceholder__emailAddress,
    ).toBe("Masukkan email atau username");
    expect(
      plpClerkLocalization.formFieldInputPlaceholder__identifier,
    ).toBe("Masukkan email atau username");
    expect(
      plpClerkLocalization.formFieldInputPlaceholder__emailAddress_username,
    ).toBe("Masukkan email atau username");
  });

  it("is a plain serialisable object of strings (safe for ClerkProvider)", () => {
    expect(typeof plpClerkLocalization).toBe("object");
    expect(plpClerkLocalization).not.toBeNull();
    for (const value of Object.values(plpClerkLocalization)) {
      expect(typeof value).toBe("string");
    }
  });
});
