import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin, createTestSuperadmin } from "./test_admin_helpers";

async function seedAnnouncement(t: ReturnType<typeof convexTest>) {
  return t.run(async (ctx) => {
    const storageId = await ctx.storage.store(new Blob(["image"], { type: "image/png" }));
    // convex-test omits MIME metadata on store(); emulate the browser upload receipt.
    await ctx.db.patch(storageId, { contentType: "image/png" });
    const imageUrl = await ctx.storage.getUrl(storageId);
    const announcementId = await ctx.db.insert("pushAnnouncements", {
      title: "Announcement fixture",
      body: "Persisted history",
      imageUrl: imageUrl ?? undefined,
      recipientCount: 0,
      successCount: 0,
      failureCount: 0,
      sentAt: 1,
    });
    return { announcementId, storageId, imageUrl };
  });
}

describe("Announcements capability parity", () => {
  it.each([
    "getAnnouncementAudienceStats",
    "listAnnouncementHistory",
    "generateAnnouncementImageUploadUrl",
    "getAnnouncementImageUrl",
    "listDeliveriesForAnnouncement",
    "deleteAnnouncement",
  ] as const)("rejects %s without the Announcements grant", async (operation) => {
    const t = convexTest(schema, convexModules);
    const adminToken = await t.run((ctx) => createTestAdmin(ctx, `announcement-denied-${operation}`, ["review_approval"]));
    const { announcementId, storageId } = await seedAnnouncement(t);
    const request = operation === "getAnnouncementAudienceStats"
      ? t.query(api.push.getAnnouncementAudienceStats, { adminToken })
      : operation === "listAnnouncementHistory"
        ? t.query(api.push.listAnnouncementHistory, { adminToken })
        : operation === "generateAnnouncementImageUploadUrl"
          ? t.mutation(api.push.generateAnnouncementImageUploadUrl, { adminToken })
          : operation === "getAnnouncementImageUrl"
            ? t.query(api.push.getAnnouncementImageUrl, { adminToken, storageId })
            : operation === "listDeliveriesForAnnouncement"
              ? t.query(api.push.listDeliveriesForAnnouncement, { adminToken, announcementId })
              : t.mutation(api.push.deleteAnnouncement, { adminToken, announcementId });

    await expect(request).rejects.toThrow("Tidak memiliki izin 'announcements'.");
    await expect(t.run((ctx) => ctx.db.get(announcementId))).resolves.not.toBeNull();
  });

  it.each(["admin", "superadmin"] as const)("preserves image/history readback and deletion for an authorized %s", async (role) => {
    const t = convexTest(schema, convexModules);
    const adminToken = await t.run((ctx) => role === "superadmin"
      ? createTestSuperadmin(ctx, `announcement-authorized-${role}`)
      : createTestAdmin(ctx, `announcement-authorized-${role}`, ["announcements"]));
    const { announcementId, storageId, imageUrl } = await seedAnnouncement(t);

    await expect(t.mutation(api.push.generateAnnouncementImageUploadUrl, { adminToken })).resolves.toEqual(expect.any(String));
    await expect(t.query(api.push.getAnnouncementImageUrl, { adminToken, storageId })).resolves.toBe(imageUrl);
    await expect(t.query(api.push.getAnnouncementAudienceStats, { adminToken })).resolves.toMatchObject({ totalProfiles: 0 });
    const [history] = await t.query(api.push.listAnnouncementHistory, { adminToken });
    expect(history).toMatchObject({ _id: announcementId, imageUrl });
    await expect(t.query(api.push.listDeliveriesForAnnouncement, { adminToken, announcementId })).resolves.toEqual([]);
    // The public projection keeps its existing image/label contract without admin auth.
    await expect(t.query(api.push.listLatestAnnouncements, {})).resolves.toEqual([
      expect.objectContaining({ _id: announcementId, imageUrl, title: "Announcement fixture" }),
    ]);
    await expect(t.mutation(api.push.deleteAnnouncement, { adminToken, announcementId })).resolves.toMatchObject({ deleted: true });
    await expect(t.run((ctx) => ctx.db.get(announcementId))).resolves.toBeNull();
    await expect(t.mutation(api.push.deleteAnnouncement, { adminToken, announcementId })).resolves.toMatchObject({ deleted: false });
  });
});
