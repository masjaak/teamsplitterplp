import { describe, expect, it } from "vitest";
import { resolveCommunityInviteGate } from "./communityInvites";

describe("Stage 4.2 admin-selected community invite policy", () => {
  it("does not require an allowlist but still enforces the configured maximum", () => {
    expect(
      resolveCommunityInviteGate({
        mode: "controlled_test",
        recipientPolicy: "admin_selected",
        allowedProfileIds: [],
        selectedProfileIds: ["profile-a", "profile-b"],
        recipientCount: 2,
        maximumRecipients: 50,
      }),
    ).toEqual({ allowed: true });
    expect(
      resolveCommunityInviteGate({
        mode: "controlled_test",
        recipientPolicy: "admin_selected",
        allowedProfileIds: [],
        selectedProfileIds: ["profile-a"],
        recipientCount: 51,
        maximumRecipients: 50,
      }),
    ).toEqual({ allowed: false, reason: "limit" });
  });
});
