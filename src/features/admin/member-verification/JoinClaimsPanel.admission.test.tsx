// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  mutation: vi.fn(),
  admission: { status: "blocked", reason: "Keanggotaan WhatsApp belum dibuktikan Hermes." } as
    { status: "blocked"; reason: string } | { status: "ready"; reason: null },
}));
vi.mock("convex/react", () => ({
  useMutation: () => harness.mutation,
  useQuery: (reference: unknown, args: unknown) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(reference as never).split(":")[1];
    const claim = {
      claimId: "claim-1", status: "confirmed", attemptCount: 1, claimedAt: 1_000,
      lastClaimedAt: 1_000, reviewedAt: 1_000, reviewNote: null, confirmedAt: 1_000,
      confirmedBy: "Review Admin", rejectedAt: null, campaign: null,
      member: { displayName: "Waiting Member", username: null, whatsappDisplayName: null,
        verificationStatus: "needs_review", inviteStatus: "inbox_created", invitedAt: 1_000,
        openedAt: 1_000, ctaClickedAt: 1_000, accessState: "restricted" },
      approvalHandoff: harness.admission, audit: [],
    };
    if (name === "listJoinClaims") return { page: [claim], continueCursor: "", isDone: true };
    if (name === "getJoinClaimForAdmin") return claim;
    if (name === "getJoinClaimSummary") return { pending: { count: 0, capped: false }, confirmed: { count: 1, capped: false }, rejected: { count: 0, capped: false } };
    if (name === "listCampaigns") return [];
    throw new Error(`Unexpected query ${name}`);
  },
}));
import { JoinClaimsPanel } from "./JoinClaimsPanel";

afterEach(cleanup);
beforeEach(() => {
  harness.mutation.mockReset();
  harness.admission = { status: "blocked", reason: "Keanggotaan WhatsApp belum dibuktikan Hermes." };
});

describe("claim approval admission readback", () => {
  it("shows the projected proof blocker and reacts to readiness without a sync mutation", () => {
    const view = render(<JoinClaimsPanel adminToken="review-token" initialClaimId="claim-1" />);
    expect(screen.getAllByText(harness.admission.reason!)).not.toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Setujui sebagai Member PLP" })).toBeNull();
    harness.admission = { status: "ready", reason: null };
    view.rerender(<JoinClaimsPanel adminToken="review-token" initialClaimId="claim-1" />);
    expect(screen.getByRole("button", { name: "Setujui sebagai Member PLP" })).not.toBeNull();
    expect(harness.mutation).not.toHaveBeenCalled();
  });

  it("disables an open confirmation when reactive proof admission is revoked", () => {
    harness.admission = { status: "ready", reason: null };
    const view = render(<JoinClaimsPanel adminToken="review-token" initialClaimId="claim-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Setujui sebagai Member PLP" }));
    expect((within(screen.getByRole("alertdialog")).getByRole("button", { name: "Ya, Setujui Member" }) as HTMLButtonElement).disabled).toBe(false);
    harness.admission = { status: "blocked", reason: "Keanggotaan WhatsApp belum dibuktikan Hermes." };
    view.rerender(<JoinClaimsPanel adminToken="review-token" initialClaimId="claim-1" />);
    const dialog = within(screen.getByRole("alertdialog"));
    expect((dialog.getByRole("button", { name: "Ya, Setujui Member" }) as HTMLButtonElement).disabled).toBe(true);
    expect(dialog.getByText(harness.admission.reason)).not.toBeNull();
    expect(harness.mutation).not.toHaveBeenCalled();
  });
});
