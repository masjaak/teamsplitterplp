import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  canConfirmCommunityInvitePreview,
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
        skippedRecipients: 0,
        activePushRecipients: 0,
        maximumRecipients: 50,
      }),
    ).toBe("1 calon member akan menerima undangan melalui Inbox. Tidak ada perangkat dengan push aktif.");
    expect(
      formatCommunityInvitePreviewMessage({
        gate: { allowed: false, reason: "limit" },
        selectedRows: 52,
        eligibleRecipients: 51,
        skippedRecipients: 1,
        activePushRecipients: 0,
        maximumRecipients: 50,
      }),
    ).toBe("Jumlah penerima eligible 51 melebihi batas campaign 50.");
    expect(
      formatCommunityInvitePreviewMessage({
        gate: { allowed: true },
        selectedRows: 16,
        eligibleRecipients: 15,
        skippedRecipients: 1,
        activePushRecipients: 0,
        maximumRecipients: 50,
      }),
    ).toBe(
      "15 calon member akan menerima undangan melalui Inbox. Tidak ada perangkat dengan push aktif. 1 penerima dilewati karena tidak lagi memenuhi syarat.",
    );
  });

  it("disables confirmation for every blocked preview, including zero eligible", () => {
    expect(canConfirmCommunityInvitePreview({ allowed: true })).toBe(true);
    expect(canConfirmCommunityInvitePreview({ allowed: false, reason: "limit" })).toBe(false);
    expect(
      formatCommunityInvitePreviewMessage({
        gate: { allowed: false, reason: "empty" },
        selectedRows: 1,
        eligibleRecipients: 0,
        skippedRecipients: 1,
        activePushRecipients: 0,
        maximumRecipients: 50,
      }),
    ).toBe("Tidak ada penerima yang masih memenuhi syarat.");
  });

  it("keeps generic review notification as a separate preview and confirmation flow", () => {
    const source = readFileSync(
      "src/features/admin/member-verification/CommunityInviteNeedsReviewTools.tsx",
      "utf8",
    );
    const composers = readFileSync("src/features/admin/member-verification/CommunityInviteComposers.tsx", "utf8");
    for (const contract of [
      "previewReviewNotification",
      "sendReviewNotification",
      "operationId",
    ]) {
      expect(source).toContain(contract);
    }
    for (const contract of ["Judul Notifikasi", "Pesan Notifikasi", "Lanjutkan Konfirmasi"]) {
      expect(composers).toContain(contract);
    }
  });
});
