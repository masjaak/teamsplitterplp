// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicReviewAdminRow } from "./types";

const harness = vi.hoisted(() => ({
  rows: [] as unknown[],
  mutate: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock("convex/react", () => ({
  useQuery: () => harness.rows,
  useMutation: (reference: unknown) => (args: unknown) =>
    harness.mutate(getFunctionName(reference as never), args),
}));
vi.mock("sonner", () => ({ toast: { success: harness.success, error: harness.error } }));

import { useReviewApproval } from "./useReviewApproval";
import { ReviewApprovalPanel } from "./ReviewApprovalPanel";

function row(status: PublicReviewAdminRow["status"], isVisible = false): PublicReviewAdminRow {
  return {
    _id: "review-1",
    reviewId: "review-1",
    displayName: "Member",
    roleLabel: "MEMBER PLP",
    reviewText: "Komunitas mabar bersama.",
    consentPublic: true,
    status,
    adminStatus: status,
    isVisible,
    active: isVisible,
    createdAt: 1,
    updatedAt: 2,
  };
}

beforeEach(() => {
  harness.rows = [row("pending")];
  harness.mutate.mockReset();
  harness.success.mockReset();
  harness.error.mockReset();
});
afterEach(cleanup);

describe("Review Approval canonical query state", () => {
  // Canonical state transitions, while the same workflow stays mounted:
  // pending -> approved/visible -> approved/hidden -> approved/visible;
  // approved -> external rejected/blocked; acknowledged block -> later canonical snapshot.
  it("shows Hide and Show readback after an acknowledged approval", async () => {
    const { result, rerender } = renderHook(() => useReviewApproval("admin-token", true));
    harness.mutate.mockImplementation(async (name: string, args: { isVisible?: boolean }) => {
      harness.rows = [row("approved", name.endsWith(":setStatus") ? true : args.isVisible)];
      rerender(); // Query state can advance before the mutation promise resolves.
      return { ok: true, reviewId: "review-1", adminStatus: "approved" };
    });
    await act(() => result.current.updateReviewStatus("review-1", "approved"));
    expect(result.current.sortedReviews[0]).toMatchObject({
      adminStatus: "approved",
      isVisible: true,
    });
    await act(() => result.current.updateReviewVisibility("review-1", false));
    expect(result.current.sortedReviews[0]).toMatchObject({
      adminStatus: "approved",
      isVisible: false,
    });
    await act(() => result.current.updateReviewVisibility("review-1", true));
    expect(result.current.sortedReviews[0].isVisible).toBe(true);
  });

  it.each(["rejected", "blocked"] as const)(
    "reflects external %s in rows, counts and filters after local approval",
    async (status) => {
      const { result, rerender } = renderHook(() => useReviewApproval("admin-token", true));
      harness.mutate.mockResolvedValue({ ok: true, reviewId: "review-1", adminStatus: "approved" });
      await act(() => result.current.updateReviewStatus("review-1", "approved"));
      harness.rows = [row(status)];
      rerender();
      expect(result.current.sortedReviews[0]).toMatchObject({
        adminStatus: status,
        isVisible: false,
      });
      expect(result.current.reviewCounts[status]).toBe(1);
      expect(result.current.reviewCounts.approved).toBe(0);
      act(() => result.current.setReviewFilter(status));
      expect(result.current.sortedReviews).toHaveLength(1);
    },
  );

  it("follows a later canonical snapshot after an acknowledged block", async () => {
    const { result, rerender } = renderHook(() => useReviewApproval("admin-token", true));
    harness.mutate.mockImplementation(async (_: string, args: { moderationStatus: string }) => {
      const blocked = args.moderationStatus === "blocked";
      harness.rows = [row(blocked ? "blocked" : "pending")];
      rerender();
      return {
        ok: true,
        sourceReviewId: "review-1",
        adminStatus: blocked ? "blocked" : "pending",
        affectedReviewIds: ["review-1"],
      };
    });
    await act(() => result.current.updateReviewerModeration("review-1", "blocked"));
    expect(result.current.reviewCounts.blocked).toBe(1);
    await act(() => result.current.updateReviewerModeration("review-1", "normal"));
    expect(result.current.reviewCounts.pending).toBe(1);
    expect(result.current.reviewCounts.blocked).toBe(0);
  });

  it("keeps acknowledgment validation and leaves canonical state unchanged on a bad result", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { result } = renderHook(() => useReviewApproval("admin-token", true));
      harness.mutate.mockResolvedValue({
        ok: true,
        reviewId: "other-review",
        adminStatus: "approved",
      });
      await act(() => result.current.updateReviewStatus("review-1", "approved"));
      expect(result.current.reviewCounts.pending).toBe(1);
      expect(harness.success).not.toHaveBeenCalled();
      expect(harness.error).toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });
});

describe("Review Approval action parity", () => {
  it("searches the current status-filtered records and explains an empty search", () => {
    harness.rows = [
      row("pending"),
      {
        ...row("approved"),
        _id: "r2",
        reviewId: "r2",
        displayName: "Kapten",
        reviewText: "Jadwal turnamen jelas.",
      },
    ];
    function Panel() {
      return <ReviewApprovalPanel state={useReviewApproval("admin-token", true)} />;
    }
    render(<Panel />);
    const search = screen.getByRole("textbox", { name: "Cari review" });
    fireEvent.change(search, { target: { value: "TURNAMEN" } });
    expect(screen.getByText("Kapten")).not.toBeNull();
    expect(screen.queryByText("Member")).toBeNull();
    fireEvent.change(search, { target: { value: "tidak ada" } });
    expect(screen.getByRole("status").textContent).toContain("Tidak ada review yang cocok");
    fireEvent.change(search, { target: { value: "" } });
    expect(screen.getByText("Member")).not.toBeNull();
    expect(screen.getByText("Kapten")).not.toBeNull();
    expect(document.querySelector("select")).toBeNull();
    expect(screen.getByRole("combobox", { name: "Status review" })).not.toBeNull();
  });

  it.each([
    ["pending", false],
    ["rejected", false],
    ["approved", true],
    ["blocked", true],
  ] as const)("canonical %s has Approve disabled=%s", (status, disabled) => {
    harness.rows = [row(status)];
    function Panel() {
      return <ReviewApprovalPanel state={useReviewApproval("admin-token", true)} />;
    }
    const view = render(<Panel />);
    expect((view.getByRole("button", { name: "Approve" }) as HTMLButtonElement).disabled).toBe(
      disabled,
    );
  });
});
