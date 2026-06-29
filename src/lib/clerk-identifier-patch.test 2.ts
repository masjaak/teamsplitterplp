import { describe, expect, it } from "vitest";
import {
  isIdentifierEmailInput,
  shouldDisableNativeValidationForInput,
  shouldPatchIdentifierRoute,
} from "./clerk-identifier-patch";

// Decides whether a Clerk input is the sign-in IDENTIFIER field that's
// (wrongly) rendered as type="email" and should be relaxed to text so
// usernames aren't blocked by the browser's email-format validation.
//
// Rule: must be type="email" AND have an identifier-ish hint
// (name/placeholder/autocomplete/aria-label mentioning email, username,
// or identifier). Password / code / unrelated inputs must NOT match.
describe("isIdentifierEmailInput", () => {
  it("matches email input named 'identifier'", () => {
    expect(isIdentifierEmailInput({ type: "email", name: "identifier" })).toBe(true);
  });

  it("matches email input whose placeholder mentions username", () => {
    expect(
      isIdentifierEmailInput({
        type: "email",
        placeholder: "Masukkan email atau username",
      }),
    ).toBe(true);
  });

  it("matches via autocomplete or aria-label hints", () => {
    expect(isIdentifierEmailInput({ type: "email", autocomplete: "username" })).toBe(true);
    expect(isIdentifierEmailInput({ type: "email", ariaLabel: "Email address" })).toBe(true);
  });

  it("does NOT match non-email inputs (password / code / text)", () => {
    expect(isIdentifierEmailInput({ type: "password", name: "password" })).toBe(false);
    expect(isIdentifierEmailInput({ type: "text", name: "code" })).toBe(false);
    expect(isIdentifierEmailInput({ type: "tel", name: "otp" })).toBe(false);
  });

  it("does NOT match an email input with no identifier-ish hints", () => {
    // e.g. a hypothetical newsletter field — leave it as a real email field.
    expect(isIdentifierEmailInput({ type: "email", name: "newsletter_subscribe" })).toBe(false);
  });

  it("is case-insensitive on hints", () => {
    expect(isIdentifierEmailInput({ type: "email", name: "IDENTIFIER" })).toBe(true);
    expect(isIdentifierEmailInput({ type: "email", placeholder: "USERNAME" })).toBe(true);
  });

  it("tolerates null/undefined attributes", () => {
    expect(isIdentifierEmailInput({ type: "email" })).toBe(false);
    expect(
      isIdentifierEmailInput({
        type: "email",
        name: null,
        placeholder: null,
        autocomplete: null,
        ariaLabel: null,
      }),
    ).toBe(false);
  });
});

describe("shouldDisableNativeValidationForInput", () => {
  it("only disables validation for the identifier input form", () => {
    expect(shouldDisableNativeValidationForInput({ type: "email", name: "identifier" })).toBe(true);
    expect(
      shouldDisableNativeValidationForInput({
        type: "hidden",
        name: "strategy",
        ariaLabel: "Discord",
      }),
    ).toBe(false);
    expect(shouldDisableNativeValidationForInput({ type: "submit", name: "oauth_google" })).toBe(
      false,
    );
  });
});

describe("shouldPatchIdentifierRoute", () => {
  it("patches on /sign-in and its sub-paths", () => {
    expect(shouldPatchIdentifierRoute("/sign-in")).toBe(true);
    expect(shouldPatchIdentifierRoute("/sign-in/factor-one")).toBe(true);
  });

  it("does NOT patch sign-up (its email field needs email format)", () => {
    expect(shouldPatchIdentifierRoute("/sign-up")).toBe(false);
    expect(shouldPatchIdentifierRoute("/sign-up/verify-email-address")).toBe(false);
  });

  it("does NOT patch the default / route (shows sign-up view)", () => {
    expect(shouldPatchIdentifierRoute("/")).toBe(false);
  });

  it("does NOT patch unrelated routes", () => {
    expect(shouldPatchIdentifierRoute("/profile")).toBe(false);
    expect(shouldPatchIdentifierRoute("/sign-information")).toBe(false);
  });
});
