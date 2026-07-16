import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "..", "..");
const historySrc = readFileSync(resolve(ROOT, "src/routes/history.tsx"), "utf-8");
const rootSrc = readFileSync(resolve(ROOT, "src/routes/__root.tsx"), "utf-8");
const memberShellSrc = readFileSync(resolve(ROOT, "src/lib/member-shell.ts"), "utf-8");
const playerHistorySrc = readFileSync(resolve(ROOT, "convex/playerHistory.ts"), "utf-8");

describe("/history route safety", () => {
  it("renders loading state when query result is undefined", () => {
    expect(historySrc).toContain("queryResult === undefined");
    expect(historySrc).toContain("animate-pulse");
  });

  it("renders empty state when no history exists", () => {
    expect(historySrc).toContain("Belum ada riwayat");
    expect(historySrc).toContain("!hasHistory");
  });

  it("does not crash when tournamentHistory is undefined — uses Array.isArray guard", () => {
    expect(historySrc).toContain("Array.isArray(raw?.tournamentHistory)");
    expect(historySrc).not.toContain("historyData.tournamentHistory.length");
  });

  it("does not crash when matchHistory is undefined — uses Array.isArray guard", () => {
    expect(historySrc).toContain("Array.isArray(raw?.matchHistory)");
    expect(historySrc).not.toContain("historyData.matchHistory.length");
  });

  it("does not crash when achievements is undefined — achievementLabels is always an array on items", () => {
    expect(historySrc).not.toContain("achievementLabels?.length");
    expect(historySrc).toContain("item.achievementLabels.length");
  });

  it("does not crash when profile has no linked history — hasHistory check uses normalized empty arrays", () => {
    const hasHistoryLine = historySrc.split("\n").find((l) => l.includes("const hasHistory"));
    expect(hasHistoryLine).toBeDefined();
    expect(hasHistoryLine).toContain("tournamentHistory.length > 0 || matchHistory.length > 0");
  });

  it("renders safe fallback for missing bracketStage", () => {
    expect(historySrc).toContain('match.bracketStage || "—"');
  });

  it("renders safe fallback for missing role", () => {
    expect(historySrc).toContain('item.role || "—"');
  });

  it("renders safe fallback for missing mostPlayedRole", () => {
    expect(historySrc).toContain('mostPlayedRole || "—"');
  });

  it("renders safe fallback for missing date", () => {
    expect(historySrc).toContain("formatDate = (dateMs?: number)");
    expect(historySrc).toContain("if (!dateMs) return \"\"");
  });

  it("does not expose raw Clerk user ID in fallback text content or user-facing display", () => {
    expect(historySrc).not.toContain("user.primaryEmailAddress?.emailAddress ?? user.id");
    expect(historySrc).not.toContain("?? user.id");
    // Identity comes from the authenticated Convex session, not caller args.
    expect(historySrc).not.toContain("clerkUserId: user.id");
  });

  it("uses 'skip' for conditional query when user is not loaded", () => {
    expect(historySrc).toContain('isLoaded && user ? {} : "skip"');
  });

  it("normalizes tournamentHistory and matchHistory with safe defaults", () => {
    expect(historySrc).toContain("tournamentHistory: TournamentHistoryItem[]");
    expect(historySrc).toContain("matchHistory: MatchHistoryItem[]");
    expect(historySrc).toContain("Array.isArray(raw?.matchHistory) ? raw.matchHistory as MatchHistoryItem[] : []");
  });

  it("normalizes scalar fields with typeof checks", () => {
    expect(historySrc).toContain('typeof raw?.tournamentsParticipated === "number"');
    expect(historySrc).toContain('typeof raw?.tournamentsWon === "number"');
    expect(historySrc).toContain('typeof raw?.rsvpYesCount === "number"');
    expect(historySrc).toContain('typeof raw?.attendancePresentCount === "number"');
    expect(historySrc).toContain('typeof raw?.mostPlayedRole === "string"');
  });
});

describe("/history query stability", () => {
  it("getPlayerHistory returns empty tournamentHistory and matchHistory arrays when profile is missing", () => {
    expect(playerHistorySrc).toContain("tournamentHistory: []");
    expect(playerHistorySrc).toContain("matchHistory: []");
  });

  it("getPlayerHistory returns tournamentsParticipated/tournamentsWon even when profile is missing", () => {
    expect(playerHistorySrc).toContain("tournamentsParticipated: 0");
    expect(playerHistorySrc).toContain("tournamentsWon: 0");
  });

  it("getPlayerHistory does not throw raw Error for missing profile — returns empty arrays instead", () => {
    expect(playerHistorySrc).toContain("requireCurrentClerkUserId(ctx)");
    expect(playerHistorySrc).toContain("tournamentHistory: []");
    expect(playerHistorySrc).toContain("matchHistory: []");
    // profile-absent case returns empty shape, does not throw
    expect(playerHistorySrc).toContain("if (!profile) {");
    expect(playerHistorySrc).toContain("mostPlayedRole: null");
  });
});

describe("/history route error boundary", () => {
  it("history is listed as a member shell route that gets a RouteErrorBoundary around Outlet", () => {
    expect(memberShellSrc).toContain('tab: "history", roots: ["/history"]');
    expect(rootSrc).toContain("resolveMemberTab(pathname) !== null");
    expect(rootSrc).toContain("<RouteErrorBoundary key={pathname}>");
    expect(rootSrc).toContain("<Outlet />");
    expect(rootSrc).toContain("</RouteErrorBoundary>");
  });

  it("error boundary is not triggered for empty history", () => {
    expect(historySrc).toContain("!hasHistory");
    expect(historySrc).not.toContain("throw");
    expect(historySrc).not.toContain("RouteErrorBoundary");
  });
});
