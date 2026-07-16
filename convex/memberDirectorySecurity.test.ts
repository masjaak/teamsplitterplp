import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedProfile(
  t: ReturnType<typeof createTest>,
  clerkUserId: string,
  memberStatus: "pending_review" | "verified_member" | "rejected" | "banned",
  overrides: Record<string, unknown> = {},
) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("profiles", {
      clerkUserId,
      displayName: "Eligible Member",
      whatsappName: "081234567890",
      ingameNickname: `nick-${clerkUserId}`,
      ingameNicknameDisplay: `Nick ${clerkUserId}`,
      mobileLegendId: `mlbb-${clerkUserId}`,
      mainRole: "Mid",
      currentRank: "Mythic",
      province: "DKI Jakarta",
      cityOrRegency: "Jakarta",
      reasonToJoin: "Community",
      cultureConsent: true,
      memberStatus,
      submittedAt: now,
      participationStatus: "active",
      allowNotifications: true,
      calendarConnected: false,
      registrationMode: "solo",
      createdAt: now,
      updatedAt: now,
      ...overrides,
    });
  });
}

async function seedDirectoryRows(t: ReturnType<typeof createTest>, matchedProfileId: any) {
  await t.run(async (ctx) => {
    const now = Date.now();
    const importId = await ctx.db.insert("memberImports", {
      fileName: "security-fixture.csv",
      uploadedAt: now,
      rowCount: 2,
      status: "imported",
      source: "csv",
      createdAt: now,
      updatedAt: now,
    });
    for (const [rowNumber, nickname] of ["Safe Alpha", "Safe Beta"].entries()) {
      await ctx.db.insert("memberDatabaseRows", {
        importId,
        rowNumber: rowNumber + 1,
        displayName: nickname,
        plpUsername: nickname.toLowerCase().replace(" ", "_"),
        mlbbNickname: nickname,
        mlbbId: `private-mlbb-${rowNumber}`,
        role: "Mid",
        rank: "Mythic",
        city: "Jakarta",
        province: "DKI Jakarta",
        email: "private@example.com",
        phone: "081234567890",
        status: rowNumber === 0 ? "claimed" : "unclaimed",
        matchedClerkUserId: "user_private",
        matchedProfileId,
        rawRow: JSON.stringify({ private: true }),
        normalizedSearchText: nickname.toLowerCase(),
        createdAt: now,
        updatedAt: now,
      });
    }
  });
}

describe("member directory authorization", () => {
  it("rejects signed-out, missing, ineligible, incomplete, and restricted callers", async () => {
    const t = createTest();
    await seedProfile(t, "pending", "pending_review");
    await seedProfile(t, "rejected", "rejected");
    await seedProfile(t, "banned", "banned");
    await seedProfile(t, "incomplete", "verified_member", { province: undefined });
    await seedProfile(t, "restricted", "verified_member", { moderationStatus: "security_review" });

    await expect(t.query(api.memberDirectory.searchSafeMemberDatabaseRows, {})).rejects.toThrow(
      "Unauthorized",
    );
    await expect(
      t
        .withIdentity({ subject: "missing", issuer: "https://clerk.test" })
        .query(api.memberDirectory.searchSafeMemberDatabaseRows, {}),
    ).rejects.toThrow("Akses member belum tersedia");

    for (const clerkUserId of ["pending", "rejected", "banned", "incomplete", "restricted"]) {
      await expect(
        t
          .withIdentity({ subject: clerkUserId, issuer: "https://clerk.test" })
          .query(api.memberDirectory.searchSafeMemberDatabaseRows, {}),
      ).rejects.toThrow("Akses member belum tersedia");
    }
  });

  it("returns only the fields used by the UI and keeps search/limit working", async () => {
    const t = createTest();
    const profileId = await seedProfile(t, "approved", "verified_member");
    await seedDirectoryRows(t, profileId);
    const approved = t.withIdentity({ subject: "approved", issuer: "https://clerk.test" });

    const result = await approved.query(api.memberDirectory.searchSafeMemberDatabaseRows, {
      search: "alpha",
      limit: 1,
    });

    expect(result.total).toBe(1);
    expect(result.rows).toEqual([
      {
        displayName: "Safe Alpha",
        plpUsername: "safe_alpha",
        mlbbNickname: "Safe Alpha",
        role: "Mid",
        rank: "Mythic",
        city: "Jakarta",
        province: "DKI Jakarta",
        status: "claimed",
      },
    ]);
    expect(JSON.stringify(result)).not.toMatch(
      /private-mlbb|private@example\.com|081234567890|user_private|private\":true/,
    );
    for (const key of ["id", "_id", "matchedProfileId", "matchedClerkUserId", "mlbbId", "rawRow"]) {
      expect(result.rows[0]).not.toHaveProperty(key);
    }
  });
});
