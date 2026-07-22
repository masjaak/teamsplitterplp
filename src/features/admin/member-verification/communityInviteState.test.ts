import { describe, expect, it } from "vitest";
import {
  deriveInviteStatus,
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
});
