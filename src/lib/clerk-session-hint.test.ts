import { expect, it } from "vitest";
import { hasClerkSessionHint } from "./clerk-session-hint";

// Clerk's __client_uat: a timestamp while signed in, 0 or absent while signed out.
it.each([
  ["", false],
  ["theme=dark", false],
  ["__client_uat=0", false],
  ["__client_uat=0; __client_uat_AbC-1_x=0", false],
  ["__client_uat=1798017395", true],
  ["a=1; __client_uat_AbC-1_x=1798017395; b=2", true],
  ["not__client_uat=1798017395", false],
])("reads %j as signed in: %s", (cookie, expected) => {
  expect(hasClerkSessionHint(cookie)).toBe(expected);
});
