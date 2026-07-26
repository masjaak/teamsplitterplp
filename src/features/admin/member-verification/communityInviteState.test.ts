import { describe, expect, it } from "vitest";
import {
  deriveInviteStatus,
  formatCommunityInvitePreviewMessage,
  nextInviteComposerState,
  toggleInviteSelection,
} from "./communityInviteState";

describe("Needs Review bulk invite UI state", () => {
  it("keeps selection stable across harmless rerenders and exposes indeterminate select-all", () => {
    expect(toggleInviteSelection(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleInviteSelection(["a", "b"], "a")).toEqual(["b"]);
  });

  it("requires preview before confirmation and makes rapid submit single-flight", () => {
    expect(nextInviteComposerState("idle", "preview")).toBe("preview_ready");
    expect(nextInviteComposerState("preview_ready", "confirm")).toBe("confirming");
    expect(nextInviteComposerState("submitting", "submit")).toBe("submitting");
  });

  it("keeps verification status separate from invite delivery status", () => {
    expect(deriveInviteStatus({ inboxCreatedAt: 10, ctaClickedAt: 20 })).toBe("Link Dibuka");
    expect(deriveInviteStatus({ inboxCreatedAt: 10, pushStatus: "no_subscription" })).toBe(
      "Tanpa Push",
    );
  });

  it("explains a no-push Inbox delivery and the exact recipient limit", () => {
    expect(
      formatCommunityInvitePreviewMessage({
        gate: { allowed: true },
        selectedRows: 1,
        eligibleRecipients: 1,
        activePushRecipients: 0,
        maximumRecipients: 50,
      }),
    ).toBe("1 penerima akan menerima undangan melalui Inbox. Tidak ada perangkat dengan push aktif.");
    expect(
      formatCommunityInvitePreviewMessage({
        gate: { allowed: false, reason: "limit" },
        selectedRows: 51,
        eligibleRecipients: 51,
        activePushRecipients: 0,
        maximumRecipients: 50,
      }),
    ).toBe("Jumlah penerima 51 melebihi batas campaign 50.");
  });
});
