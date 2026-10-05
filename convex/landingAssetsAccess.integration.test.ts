import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin, createTestSuperadmin } from "./test_admin_helpers";

describe("Landing Assets capability parity", () => {
  it.each(["listUpcomingEventAdmin", "createUpcomingEventSlide"] as const)(
    "rejects %s without the Landing Assets grant",
    async (operation) => {
      const t = convexTest(schema, convexModules);
      const adminToken = await t.run((ctx) =>
        createTestAdmin(ctx, `landing-denied-${operation}`, ["review_approval"]),
      );
      const request = operation === "listUpcomingEventAdmin"
        ? t.query(api.landingAssets.listUpcomingEventAdmin, { adminToken })
        : t.mutation(api.landingAssets.createUpcomingEventSlide, { adminToken });

      await expect(request).rejects.toThrow("Tidak memiliki izin 'landing_assets'.");
      await expect(t.run((ctx) => ctx.db.query("landingImageAssets").collect())).resolves.toEqual([]);
    },
  );

  it.each(["admin", "superadmin"] as const)(
    "preserves draft creation and readback for an authorized %s",
    async (role) => {
      const t = convexTest(schema, convexModules);
      const adminToken = await t.run((ctx) => role === "superadmin"
        ? createTestSuperadmin(ctx, `landing-authorized-${role}`)
        : createTestAdmin(ctx, `landing-authorized-${role}`, ["landing_assets"]));

      const created = await t.mutation(api.landingAssets.createUpcomingEventSlide, { adminToken });
      expect(created.ok).toBe(true);
      const slides = await t.query(api.landingAssets.listUpcomingEventAdmin, { adminToken });
      expect(slides).toHaveLength(1);
      expect(slides[0]).toMatchObject({ id: created.id, isActive: false });
      const rows = await t.run((ctx) => ctx.db.query("landingImageAssets").collect());
      expect(rows[0].updatedBy).toBe("Test Admin");
      await expect(t.query(api.landingAssets.listUpcomingEventPublic, {})).resolves.toEqual([]);
    },
  );
});
