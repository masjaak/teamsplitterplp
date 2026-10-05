import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin, createTestSuperadmin } from "./test_admin_helpers";

function createTest() { return convexTest(schema, convexModules); }

async function seedReviews(t: ReturnType<typeof createTest>) {
  return t.run(async (ctx) => Promise.all([1, 2].map((number) => ctx.db.insert("publicReviews", {
    clerkUserId: "review-owner",
    displayName: "Review Member",
    roleLabel: "MEMBER PLP",
    reviewText: `Komunitas menyenangkan untuk mabar bersama ${number}.`,
    consentPublic: true,
    status: "pending",
    isVisible: false,
    active: false,
    createdAt: 1,
    updatedAt: 1,
  }))));
}

describe("Review Approval capability parity", () => {
  it.each(["pendingCount", "listForAdmin", "setStatus", "setVisibility", "setRoleLabel", "setReviewerModerationStatus"] as const)(
    "rejects %s without the Review Approval grant", async (operation) => {
      const t = createTest();
      const adminToken = await t.run((ctx) => createTestAdmin(ctx, `review-denied-${operation}`, ["landing_assets"]));
      const [reviewId] = await seedReviews(t);
      const request = operation === "pendingCount"
        ? t.query(api.publicReviews.pendingCount, { adminToken })
        : operation === "listForAdmin"
          ? t.query(api.publicReviews.listForAdmin, { adminToken })
          : operation === "setStatus"
            ? t.mutation(api.publicReviews.setStatus, { adminToken, reviewId, status: "approved" })
            : operation === "setVisibility"
              ? t.mutation(api.publicReviews.setVisibility, { adminToken, id: reviewId, isVisible: false })
              : operation === "setRoleLabel"
                ? t.mutation(api.publicReviews.setRoleLabel, { adminToken, id: reviewId, roleLabel: "ADMIN PLP" })
                : t.mutation(api.publicReviews.setReviewerModerationStatus, { adminToken, reviewId, moderationStatus: "blocked" });
      await expect(request).rejects.toThrow("Tidak memiliki izin 'review_approval'.");
      await expect(t.run((ctx) => ctx.db.get(reviewId))).resolves.toMatchObject({ status: "pending", roleLabel: "MEMBER PLP", isVisible: false });
    },
  );

  it.each(["admin", "superadmin"] as const)("preserves moderation/persistence/public projection for an authorized %s", async (role) => {
    const t = createTest();
    const adminToken = await t.run((ctx) => role === "superadmin"
      ? createTestSuperadmin(ctx, `review-authorized-${role}`)
      : createTestAdmin(ctx, `review-authorized-${role}`, ["review_approval"]));
    const reviewIds = await seedReviews(t);
    const [reviewId] = reviewIds;
    await expect(t.query(api.publicReviews.pendingCount, { adminToken })).resolves.toBe(2);
    await expect(t.query(api.publicReviews.listForAdmin, { adminToken })).resolves.toHaveLength(2);
    await expect(t.mutation(api.publicReviews.setStatus, { adminToken, reviewId, status: "approved" })).resolves.toMatchObject({ ok: true, reviewId, adminStatus: "approved" });
    await expect(t.query(api.publicReviews.listApproved, {})).resolves.toHaveLength(1);
    await t.mutation(api.publicReviews.setVisibility, { adminToken, id: reviewId, isVisible: false });
    await expect(t.query(api.publicReviews.listApproved, {})).resolves.toEqual([]);
    await t.mutation(api.publicReviews.setRoleLabel, { adminToken, id: reviewId, roleLabel: "ADMIN PLP" });
    await expect(t.run((ctx) => ctx.db.get(reviewId))).resolves.toMatchObject({ roleLabel: "ADMIN PLP", isVisible: false });
    await t.mutation(api.publicReviews.setStatus, { adminToken, reviewId, status: "rejected" });
    const blocked = await t.mutation(api.publicReviews.setReviewerModerationStatus, { adminToken, reviewId, moderationStatus: "blocked" });
    expect(blocked).toMatchObject({ ok: true, sourceReviewId: reviewId, adminStatus: "blocked" });
    expect(blocked.affectedReviewIds.sort()).toEqual([...reviewIds].sort());
    const rows = await t.query(api.publicReviews.listForAdmin, { adminToken });
    expect(rows.every((row) => row.adminStatus === "blocked")).toBe(true);
    await expect(t.mutation(api.publicReviews.setStatus, { adminToken, reviewId, status: "approved" }))
      .rejects.toThrow("User ini sedang diblokir.");
    await expect(t.query(api.publicReviews.listForAdmin, { adminToken })).resolves.toEqual(rows);
    await expect(t.query(api.publicReviews.listApproved, {})).resolves.toEqual([]);
  });
});
