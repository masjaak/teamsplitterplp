import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/routes/home.tsx", "utf8");
const styles = readFileSync("src/styles.css", "utf8");
const pendingHome = source.slice(source.indexOf("function PendingReviewHome"));

describe("Stage 4.2H pending Home Inbox CTA", () => {
  it("uses direct router links without async work or a hard reload", () => {
    expect(source).toContain('import { Link, createFileRoute } from "@tanstack/react-router"');
    expect(pendingHome).toMatch(/<Link\s+to="\/inbox"/);
    expect(pendingHome).toMatch(/<Link\s+to="\/profile"/);
    expect(pendingHome).not.toContain("<a ");
    expect(pendingHome).not.toContain("onClick");
    expect(pendingHome).not.toContain("isLoading");
    expect(pendingHome).not.toContain("navigate(");
  });

  it("gives both CTAs one equal, accessible responsive size contract", () => {
    expect(pendingHome.match(/pending-review-cta/g)).toHaveLength(2);
    expect(pendingHome).toContain("grid grid-cols-1");
    expect(pendingHome).toContain("sm:grid-cols-2");
    expect(styles).toMatch(
      /\.pending-review-cta\s*\{[^}]*width:\s*100%;[^}]*min-height:\s*48px;[^}]*padding:\s*12px 22px;[^}]*font-weight:\s*600;[^}]*font-size:\s*15px;[^}]*line-height:\s*1\.2;[^}]*border-radius:\s*14px;/s,
    );
    expect(styles).toContain(".pending-review-cta:hover");
    expect(styles).toContain(".pending-review-cta:active");
    expect(styles).toContain(".pending-review-cta:focus-visible");
  });

  it("uses the canonical reactive unread summary on the pending Inbox CTA", () => {
    expect(pendingHome).toContain("anyApi.notifications.unreadSummary");
    expect(pendingHome).toContain("formatUnreadBadge");
    expect(pendingHome).toContain("unreadInboxLabel");
  });
});
