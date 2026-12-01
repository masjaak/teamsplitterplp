import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("uses provisioned DEV identities and ticket sign-in instead of sending verification emails", () => {
  const source = readFileSync("scripts/runtime-squad-invitation-e2e.mjs", "utf8");
  expect(source).toContain('backend("/users",');
  expect(source).toContain('backend("/sign_in_tokens",');
  expect(source).toContain('strategy: "ticket"');
  expect(source).not.toContain("/prepare_verification");
});

it("starts identity provisioning inside the cleanup boundary", () => {
  const source = readFileSync("scripts/runtime-squad-invitation-e2e.mjs", "utf8");
  expect(source).toMatch(/try \{\s+for \(const tag of tags\)/);
  expect(source).toContain("const createdMembers = Object.values(m)");
});

it("removes the temporary admin's dependent access and sessions before its account", () => {
  const source = readFileSync("scripts/runtime-squad-invitation-e2e.mjs", "utf8");
  for (const table of [
    "member_review_notifications",
    "admin_login_attempts",
    "admin_sessions",
    "admin_access",
  ]) {
    expect(source.indexOf(`delete from plp_app.${table}`)).toBeGreaterThan(0);
    expect(source.indexOf(`delete from plp_app.${table}`)).toBeLessThan(
      source.indexOf("delete from plp_app.admins"),
    );
  }
});

it("supplies current profile consent while leaving device push disabled for synthetic members", () => {
  const source = readFileSync("scripts/runtime-squad-invitation-e2e.mjs", "utf8");
  expect(source).toContain("notificationConsent: true");
  expect(source).toContain("allowNotifications: false");
});

it("reads owner-scoped Inbox detail before asserting the full invitation role", () => {
  const source = readFileSync("scripts/runtime-squad-invitation-e2e.mjs", "utf8");
  expect(source).toContain('"notifications:getMine"');
  expect(source).not.toContain("inboxB.page.some((n) => /sebagai");
});
