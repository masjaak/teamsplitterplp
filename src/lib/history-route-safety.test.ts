import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { rootApplicationSource } from "./__tests__/root-source";

const ROOT = resolve(__dirname, "..", "..");
const historySrc = ["src/routes/history.tsx", "src/features/history/HistoryRecords.tsx"]
  .map((file) => readFileSync(resolve(ROOT, file), "utf-8"))
  .join("\n");
const classifierSrc = readFileSync(resolve(ROOT, "src/lib/history-response.ts"), "utf-8");
const rootSrc = rootApplicationSource;
const memberShellSrc = readFileSync(resolve(ROOT, "src/lib/member-shell.ts"), "utf-8");
const playerHistorySrc = readFileSync(resolve(ROOT, "convex/playerHistory.ts"), "utf-8");
const playerHistoryMemberSrc = readFileSync(
  resolve(ROOT, "convex/playerHistoryMemberHandlers.ts"),
  "utf-8",
);
const playerHistoryPageSrc = readFileSync(
  resolve(ROOT, "convex/playerHistoryPageHandlers.ts"),
  "utf-8",
);
const playerHistoryProjectionSrc = readFileSync(
  resolve(ROOT, "convex/playerHistoryProjection.ts"),
  "utf-8",
);
const historyDateSrc = readFileSync(resolve(ROOT, "src/lib/history-date.ts"), "utf-8");
const profileSrc = readFileSync(resolve(ROOT, "src/routes/profile.tsx"), "utf-8");

describe("/history route safety", () => {
  it("classifies undefined as loading and renders a local skeleton", () => {
    expect(historySrc).toContain("classifyHistoryPageResponse(isLoaded ? queryResult : undefined)");
    expect(historySrc).toContain('classification.state === "initial_loading"');
    expect(historySrc).toContain("plp-m-skeleton"); // Pen skeleton (was animate-pulse)
  });

  it("uses the genuine-empty copy only for an explicit empty classification", () => {
    expect(historySrc).toContain('classification.state === "genuine_empty"');
    expect(historySrc).toContain("Belum ada partisipasi"); // Pen g83pzu empty copy
  });

  it("does not coerce missing or invalid required collections to empty arrays", () => {
    expect(classifierSrc).toContain('Object.hasOwn(value, "tournamentHistory")');
    expect(classifierSrc).toContain('Object.hasOwn(value, "matchHistory")');
    expect(classifierSrc).not.toContain("value.tournamentHistory ?? []");
    expect(classifierSrc).not.toContain("value.matchHistory ?? []");
  });

  it("does not crash when achievements is undefined — achievementLabels is always an array on items", () => {
    expect(historySrc).not.toContain("achievementLabels?.length");
    expect(historySrc).toContain("item.achievementLabels.length");
  });

  it("has separate malformed and query-error copy with local retry", () => {
    expect(historySrc).toContain("Riwayat belum dapat dibaca.");
    expect(historySrc).toContain("Riwayat belum berhasil dimuat.");
    expect(historySrc).toContain("Coba Lagi");
    expect(historySrc).toContain("retryMalformed");
  });

  it("renders safe fallback for missing bracketStage", () => {
    expect(historySrc).toContain('match.bracketStage || "—"');
  });

  it("renders safe fallback for missing role", () => {
    expect(historySrc).toContain('item.role || "—"');
  });

  it("renders safe fallback for missing date", () => {
    expect(historySrc).toContain("formatHistoryDateWib(item.createdAt)");
    expect(historySrc).toContain("formatHistoryDateWib(match.matchDate ?? match.createdAt)");
    expect(historyDateSrc).toContain("timeZone: HISTORY_TIME_ZONE");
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

  it("keeps the route shell and tab state outside the query boundary", () => {
    const boundaryIndex = historySrc.indexOf("<RouteErrorBoundary");
    expect(historySrc.indexOf("Jejak mainmu.")).toBeLessThan(boundaryIndex);
    expect(historySrc.indexOf("const [activeTab")).toBeLessThan(boundaryIndex);
    expect(historySrc.indexOf("const queryResult = useQuery")).toBeGreaterThan(boundaryIndex);
  });

  it("does not use hard reload or polling for retry", () => {
    expect(historySrc).not.toContain("window.location.reload");
    expect(historySrc).not.toContain("setInterval");
    expect(historySrc).toContain("if (retryStarted.current) return;");
  });

  it("renders canonical lifecycle and avoids a fake scheduled score", () => {
    expect(historySrc).toContain("historyLifecycleLabel");
    expect(historySrc).toContain('match.result === "scheduled"');
    expect(historySrc).toContain("match.scoreFor !== undefined");
  });

  it("resets loaded pages when the reactive first page changes", () => {
    expect(historySrc).toContain("useEffect(() => setLoadedPage(null), [queryResult])");
  });
});

describe("/history query stability", () => {
  it("uses a bounded paginated path while preserving the legacy query", () => {
    expect(playerHistorySrc).toContain("export const getPlayerHistoryPage");
    expect(playerHistoryProjectionSrc).toContain("DEFAULT_HISTORY_PAGE_SIZE = 20");
    expect(playerHistoryProjectionSrc).toContain("MAX_HISTORY_PAGE_SIZE = 50");
    expect(playerHistoryPageSrc).not.toContain(".collect()");
    expect(playerHistorySrc).toContain("export const getPlayerHistory = query");
    expect(profileSrc).not.toContain("anyApi.playerHistory.getPlayerHistory,");
  });

  it("keeps load-more local, single-flight, retryable, and non-destructive", () => {
    expect(historySrc).toContain("Muat Riwayat Lainnya");
    expect(historySrc).toContain("Memuat riwayat...");
    expect(historySrc).toContain("Riwayat berikutnya belum berhasil dimuat.");
    expect(historySrc).toContain("if (loadMoreStarted.current) return;");
    expect(historySrc).toContain("mergeHistoryItems");
  });

  it("getPlayerHistory returns empty tournamentHistory and matchHistory arrays when profile is missing", () => {
    expect(playerHistoryMemberSrc).toContain("tournamentHistory: []");
    expect(playerHistoryMemberSrc).toContain("matchHistory: []");
  });

  it("getPlayerHistory returns tournamentsParticipated/tournamentsWon even when profile is missing", () => {
    expect(playerHistoryMemberSrc).toContain("tournamentsParticipated: 0");
    expect(playerHistoryMemberSrc).toContain("tournamentsWon: 0");
  });

  it("getPlayerHistory does not throw raw Error for missing profile — returns empty arrays instead", () => {
    expect(playerHistoryMemberSrc).toContain("requireVerifiedMember(ctx, { allowMissing: true })");
    expect(playerHistoryMemberSrc).toContain("tournamentHistory: []");
    expect(playerHistoryMemberSrc).toContain("matchHistory: []");
    // profile-absent case returns empty shape, does not throw
    expect(playerHistoryMemberSrc).toContain("if (!profile) {");
    expect(playerHistoryMemberSrc).toContain("mostPlayedRole: null");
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

  it("uses a local boundary without removing the pathname-keyed route boundary", () => {
    expect(historySrc).toContain("<RouteErrorBoundary");
    expect(historySrc).toContain('setLoadMoreState("load_more_error")');
    expect(rootSrc).toContain("<RouteErrorBoundary key={pathname}>");
  });
});
