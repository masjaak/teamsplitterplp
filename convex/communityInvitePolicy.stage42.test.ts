import { describe, expect, it } from "vitest";
import {
  normalizeCommunityInviteMaxRecipients,
  normalizeCommunityInviteSettings,
  resolveCommunityInviteGate,
} from "./communityInvites";

describe("Stage 4.2 admin-selected community invite policy", () => {
  it("permits 1 through 50 admin-selected recipients without an allowlist", () => {
    for (const recipientCount of [1, 10, 40, 50]) {
      const selectedProfileIds = Array.from({ length: recipientCount }, (_, index) => `profile-${index}`);
      expect(
        resolveCommunityInviteGate({
          mode: "controlled_test",
          recipientPolicy: "admin_selected",
          allowedProfileIds: [],
          selectedProfileIds,
          recipientCount,
          maximumRecipients: 50,
        }),
      ).toEqual({ allowed: true });
    }
    expect(
      resolveCommunityInviteGate({
        mode: "controlled_test",
        recipientPolicy: "admin_selected",
        allowedProfileIds: [],
        selectedProfileIds: Array.from({ length: 51 }, (_, index) => `profile-${index}`),
        recipientCount: 51,
        maximumRecipients: 50,
      }),
    ).toEqual({ allowed: false, reason: "limit" });
  });

  it.each([undefined, 0, -1, Number.NaN, 1.5, 501])(
    "normalizes invalid legacy maximum %s to 50",
    (maximum) => {
      expect(normalizeCommunityInviteMaxRecipients(maximum)).toBe(50);
    },
  );

  it.each([1, 40, 201, 500])("preserves valid integer maximum %s", (maximum) => {
    expect(normalizeCommunityInviteMaxRecipients(maximum)).toBe(maximum);
  });

  it("normalizes one canonical effective settings contract", () => {
    expect(normalizeCommunityInviteSettings(undefined)).toEqual({
      mode: "controlled_test",
      recipientPolicy: "admin_selected",
      controlledProfileIds: [],
      maxRecipients: 50,
      productionEnabled: false,
    });
    expect(
      normalizeCommunityInviteSettings({
        mode: "production_enabled",
        recipientPolicy: undefined,
        controlledProfileIds: ["profile-a"],
        maxRecipients: 201,
      }),
    ).toEqual({
      mode: "controlled_test",
      recipientPolicy: "admin_selected",
      controlledProfileIds: ["profile-a"],
      maxRecipients: 201,
      productionEnabled: false,
    });
  });

  it("retains allowlist enforcement and never enables production mode", () => {
    expect(
      resolveCommunityInviteGate({
        mode: "controlled_test",
        recipientPolicy: "controlled_allowlist",
        allowedProfileIds: ["profile-a"],
        selectedProfileIds: ["profile-b"],
        recipientCount: 1,
        maximumRecipients: 50,
      }),
    ).toEqual({ allowed: false, reason: "controlled_allowlist" });
    expect(
      resolveCommunityInviteGate({
        mode: "production_enabled",
        recipientPolicy: "admin_selected",
        allowedProfileIds: [],
        selectedProfileIds: ["profile-a"],
        recipientCount: 1,
        maximumRecipients: 50,
      }),
    ).toEqual({ allowed: false, reason: "disabled" });
  });
});
