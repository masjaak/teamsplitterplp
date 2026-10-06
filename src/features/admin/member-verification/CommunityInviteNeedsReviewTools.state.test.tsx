// @vitest-environment happy-dom
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeVerificationDashboard } from "./memberVerificationState";

const harness = vi.hoisted(() => ({ mutate: vi.fn(), query: vi.fn() }));
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: harness.query }),
  useMutation: () => harness.mutate,
  useQuery: (reference: unknown, args: unknown) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(reference as never);
    if (name.endsWith(":getNeedsReviewInviteStatuses")) return { "profile-1": null };
    if (name.endsWith(":getNeedsReviewJoinClaimStatuses")) return { "profile-1": null };
    if (name.endsWith(":listCampaigns")) return [];
    if (name.endsWith(":previewNeedsReviewSelection")) return {
      selectedCount: 1, profileIds: ["profile-1"], maximumRecipients: 500, overLimit: false, capped: false,
    };
    throw new Error(`Unexpected fixture query: ${name}`);
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { CommunityInviteNeedsReviewTools } from "./CommunityInviteNeedsReviewTools";

afterEach(cleanup);
beforeEach(() => vi.clearAllMocks());

describe("Needs Review invitation workflow lifetime", () => {
  it("keeps recipient selection and composer form across internal tabs", () => {
    const rows = normalizeVerificationDashboard({ needsReview: [{
      profileId: "profile-1", displayName: "Member 1", bucket: "needs_review", memberStatus: "needs_review",
    }] })!.needsReview;
    const view = render(<CommunityInviteNeedsReviewTools adminToken="admin-token" rows={rows}
      renderProfile={row => <p>{row.displayName}</p>} />);
    fireEvent.click(view.getByRole("checkbox", { name: "Pilih Member 1" }));
    fireEvent.click(view.getByRole("button", { name: "Kirim Undangan Grup (1)" }));
    const dialog = view.getByRole("dialog", { name: "Kirim Undangan Grup" });
    fireEvent.change(within(dialog).getByLabelText("Campaign Title"), { target: { value: "Retained campaign title" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Tutup" }));
    fireEvent.click(view.getByRole("tab", { name: "Invite Campaigns" }));
    expect(view.queryByRole("checkbox", { name: "Pilih Member 1" })).toBeNull();
    fireEvent.click(view.getByRole("tab", { name: "Needs Review" }));
    expect((view.getByRole("checkbox", { name: "Pilih Member 1" }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(view.getByRole("button", { name: "Kirim Undangan Grup (1)" }));
    expect((within(view.getByRole("dialog", { name: "Kirim Undangan Grup" })).getByLabelText("Campaign Title") as HTMLInputElement).value)
      .toBe("Retained campaign title");
    expect(harness.mutate).not.toHaveBeenCalled();
    expect(harness.query).not.toHaveBeenCalled();
  });
});
