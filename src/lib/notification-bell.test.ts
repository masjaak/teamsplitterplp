import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatUnreadBadge, unreadInboxLabel } from "./notification-center";

const shellSource = readFileSync("src/components/MobileShell.tsx", "utf8");

describe("reactive member Inbox bell", () => {
  it("hides zero and caps the visual badge at 99+", () => {
    expect(formatUnreadBadge({ count: 0, capped: false })).toBeNull();
    expect(formatUnreadBadge({ count: 3, capped: false })).toBe("3");
    expect(formatUnreadBadge({ count: 99, capped: false })).toBe("99");
    expect(formatUnreadBadge({ count: 100, capped: true })).toBe("99+");
  });

  it("keeps its accessible label synchronized with unread state", () => {
    expect(unreadInboxLabel({ count: 0, capped: false })).toBe("Buka Inbox");
    expect(unreadInboxLabel({ count: 3, capped: false })).toBe(
      "Buka Inbox, 3 notifikasi belum dibaca",
    );
    expect(unreadInboxLabel({ count: 100, capped: true })).toBe(
      "Buka Inbox, lebih dari 99 notifikasi belum dibaca",
    );
  });

  it("uses Convex reactivity without polling and reserves a 44px target", () => {
    expect(shellSource).toContain("anyApi.notifications.unreadSummary");
    expect(shellSource).toContain('to="/inbox"');
    expect(shellSource).toContain("formatUnreadBadge");
    expect(shellSource).toContain("unreadInboxLabel");
    expect(shellSource).toContain("h-11 w-11");
    expect(shellSource).not.toContain("setInterval");
    expect(shellSource).not.toContain("pollInterval");
  });
});
