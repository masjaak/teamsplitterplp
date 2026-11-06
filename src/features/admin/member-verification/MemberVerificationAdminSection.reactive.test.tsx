import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Snapshot = { count: number; rows: Array<{ profileId: string; displayName: string }> };

let snapshot: Snapshot;
let queryCall = 0;

vi.mock("convex/react", () => ({
  useQuery: () => ({ role: "admin", status: "active", permissions: [] }),
  useConvex: () => ({ query: vi.fn() }),
  useQuery_experimental: () => {
    const isCountsQuery = queryCall++ % 2 === 0;
    if (isCountsQuery) {
      return {
        status: "success",
        data: {
          needsUpdate: 0,
          pendingReview: snapshot.count,
          profileUpdates: 0,
          needsReview: 138,
          verified: 0,
          rejected: 0,
          banned: 0,
        },
      };
    }
    return {
      status: "success",
      data: {
        rows: snapshot.rows,
        nextCursor: null,
        hasMore: false,
        totalMatched: snapshot.rows.length,
        scannedCount: snapshot.rows.length,
        isDone: true,
        capped: false,
      },
    };
  },
}));

vi.mock("@/lib/admin-auth", () => ({ getAdminToken: () => "admin-token" }));
vi.mock("../../../../convex/_generated/api", () => ({
  api: {
    auth: { getCurrentAdminAccess: {} },
    profiles: {
      manualApproveMemberVerificationProfile: {},
      previewMemberDeletion: {},
      deleteMember: {},
      approveMemberVerificationProfile: {},
      markMemberVerificationNeedsReview: {},
      rejectMemberVerificationProfile: {},
      banMemberVerificationProfile: {},
      restoreMemberVerificationPending: {},
      approveProfileUpdateRequest: {},
      rejectProfileUpdateRequest: {},
      bulkVerifyExistingProfiles: {},
      getMemberVerificationCounts: {},
      listMemberVerificationProfiles: {},
    },
  },
}));
vi.mock("@/lib/use-admin-mutation", () => ({
  useAdminMutation:
    () =>
    async ({ profileId }: { profileId: string }) => ({
      ok: true,
      profileId,
      memberStatus: "needs_review",
    }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("lucide-react", () => ({
  Search: () => null,
  ShieldCheck: () => null,
}));
vi.mock("./CommunityInviteNeedsReviewTools", () => ({
  CommunityInviteNeedsReviewTools: () => null,
}));

import { MemberVerificationAdminSection } from "./MemberVerificationAdminSection";

function makeRows(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    profileId: `profile-${index + 1}`,
    displayName: `Member ${index + 1}`,
  }));
}

function renderSnapshot(count: number, rows: number) {
  snapshot = { count, rows: makeRows(rows) };
  queryCall = 0;
  return renderToStaticMarkup(<MemberVerificationAdminSection initialSection="pending" />);
}

function setSnapshot(count: number, rows: number) {
  snapshot = { count, rows: makeRows(rows) };
}

describe("MemberVerificationAdminSection reactive count/row snapshots", () => {
  beforeEach(() => {
    snapshot = { count: 0, rows: [] };
    queryCall = 0;
  });

  function cardCount(markup: string) {
    return (markup.match(/<article/g) ?? []).length;
  }

  it("keeps the component renderable for the exact 10-to-9 mutation transition", () => {
    let markup = renderSnapshot(10, 10);
    expect(cardCount(markup)).toBe(10);

    // The successful action is followed by an independent reactive rows update.
    setSnapshot(10, 9);
    markup = renderSnapshot(snapshot.count, snapshot.rows.length);

    expect(cardCount(markup)).toBe(9);
    expect(markup).not.toContain("Data bucket member gagal dimuat. Coba lagi.");
    expect(markup).not.toContain("Halaman ini lagi ada kendala");

    setSnapshot(9, 9);
    markup = renderSnapshot(snapshot.count, snapshot.rows.length);
    expect(cardCount(markup)).toBe(9);
  });

  it("keeps the current row snapshot when the count query updates first", () => {
    renderSnapshot(10, 10);
    setSnapshot(9, 10);
    expect(cardCount(renderSnapshot(snapshot.count, snapshot.rows.length))).toBe(10);

    setSnapshot(9, 9);
    expect(cardCount(renderSnapshot(snapshot.count, snapshot.rows.length))).toBe(9);
  });

  it.each(["Manual Approve", "Needs Review", "Reject", "Ban"])(
    "keeps the selected bucket renderable after %s removes a row",
    (actionLabel) => {
      expect(renderSnapshot(10, 10)).toContain(actionLabel);
      setSnapshot(10, 9);
      const markup = renderSnapshot(snapshot.count, snapshot.rows.length);
      expect(cardCount(markup)).toBe(9);
      expect(markup).not.toContain("Halaman ini lagi ada kendala");
    },
  );

  it("renders the empty state for both last-item update orders", () => {
    renderSnapshot(1, 1);
    setSnapshot(1, 0);
    let markup = renderSnapshot(snapshot.count, snapshot.rows.length);
    expect(markup).toContain("Belum ada member pada kategori ini.");
    expect(markup).not.toContain("Halaman ini lagi ada kendala");

    setSnapshot(0, 0);
    markup = renderSnapshot(snapshot.count, snapshot.rows.length);
    expect(markup).toContain("Belum ada member pada kategori ini.");

    renderSnapshot(1, 1);
    setSnapshot(0, 1);
    markup = renderSnapshot(snapshot.count, snapshot.rows.length);
    expect(cardCount(markup)).toBe(1);
    setSnapshot(0, 0);
    markup = renderSnapshot(snapshot.count, snapshot.rows.length);
    expect(markup).toContain("Belum ada member pada kategori ini.");
  });
});
