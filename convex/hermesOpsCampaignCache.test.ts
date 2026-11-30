import { describe, expect, it, vi } from "vitest";
import type { QueryCtx } from "./_generated/server";
import { readOpsDashboard } from "./hermesOpsReadModel";

describe("Hermes website campaign reads", () => {
  it.each([
    ["completed", false, 0],
    ["completed", true, 2],
    ["cancelled", false, 2],
    [null, false, 2],
  ])("reads each shared campaign once (%s, expired %s)", async (status, expired, expected) => {
    const profiles = [1, 2].map((n) => ({
      _id: `profile${n}`,
      clerkUserId: `user${n}`,
      displayName: `Member ${n}`,
      whatsappName: `0812345678${n}`,
      ingameNickname: `Player ${n}`,
      mobileLegendId: String(n),
      mainRole: "Mid",
      currentRank: "Mythic",
      province: "DKI Jakarta",
      cityOrRegency: "Jakarta",
      reasonToJoin: "Mabar",
      cultureConsent: true,
      memberStatus: "needs_review",
      participationStatus: "active",
    }));
    const campaign = status ? {
      type: "community_invite", status, expiresAt: expired ? 1 : Date.now() + 60_000,
    } : null;
    const get = vi.fn(async () => campaign);
    const query = (table: string) => {
      const rows = table === "profiles" ? profiles : table === "notificationCampaignRecipients"
        ? [{ campaignId: "shared" }, { campaignId: "shared" }] : [];
      const builder = {
        withIndex: () => builder,
        order: () => builder,
        take: async () => rows,
        collect: async () => rows,
        first: async () => null,
        unique: async () => null,
      };
      return builder;
    };
    const snapshot = await readOpsDashboard({ db: { query, get } } as unknown as QueryCtx);
    expect(snapshot.webSystem?.eligibleForWebInvitation).toBe(expected);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith("shared");
  });
});
