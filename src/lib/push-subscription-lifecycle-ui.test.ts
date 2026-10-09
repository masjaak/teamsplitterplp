import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { rootApplicationSource } from "./__tests__/root-source";

const lifecycle = readFileSync("src/components/PushSubscriptionLifecycle.tsx", "utf8");
const root = rootApplicationSource;
const adminAnnouncements = readFileSync(
  "src/features/admin/announcements/AnnouncementsPanel.tsx",
  "utf8",
);

describe("global push subscription lifecycle", () => {
  it("mounts for every completed signed-in session, including admin and pending routes", () => {
    expect(root).toContain("<PushSubscriptionLifecycle>{children}</PushSubscriptionLifecycle>");
    expect(root).toContain("isAdminRoute ? (\n          <PushSubscriptionLifecycle>");
  });

  it("reconciles startup, foreground, online, service-worker update, and user/key changes", () => {
    expect(lifecycle).toContain('runReconciliation("auto")');
    expect(lifecycle).toContain('"visibilitychange"');
    expect(lifecycle).toContain('"online"');
    expect(lifecycle).toContain('"focus"');
    expect(lifecycle).toContain('"controllerchange"');
    expect(lifecycle).toContain("`${user.id}:${config.vapidKeyVersion}`");
  });

  it("does not request permission during automatic reconciliation", () => {
    expect(lifecycle).toContain("const runReconciliation = useCallback");
    expect(lifecycle).toContain("requestPermission = false");
  });

  it("uses the admin test click as the explicit permission action", () => {
    expect(adminAnnouncements).toContain("reconcileCurrentDevice(true)");
  });
});
