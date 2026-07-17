import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function seedLegacyEvent(t: any, title = "Legacy Event") {
  await t.run(async (ctx) => {
    const desktop = await ctx.storage.store(new Blob(["legacy-desktop"]));
    const mobile = await ctx.storage.store(new Blob(["legacy-mobile"]));
    await ctx.db.insert("communitySettings", {
      upcomingEvents: [
        {
          id: "legacy-event",
          title,
          subtitle: "Legacy subtitle",
          imageStorageId: desktop,
          mobileImageStorageId: mobile,
          ctaHref: "/jadwal",
          isActive: true,
          sortOrder: 9,
          createdAt: 10,
          updatedAt: 20,
        },
      ],
      updatedAt: 20,
    });
  });
}

async function seedCanonicalEvent(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  t: any,
  options: { title?: string; active?: boolean } = {},
) {
  await t.run(async (ctx) => {
    const desktop = await ctx.storage.store(new Blob(["canonical-desktop"]));
    const mobile = await ctx.storage.store(new Blob(["canonical-mobile"]));
    await ctx.db.insert("landingImageAssets", {
      slotKey: "canonical-event",
      slideKey: "canonical-event",
      sectionKey: "upcoming_event",
      section: "Upcoming Event",
      label: options.title ?? "Canonical Event",
      description: "Canonical subtitle",
      altText: "Canonical banner",
      caption: "Canonical caption",
      images: [
        {
          storageId: desktop,
          sortOrder: 1,
          isActive: true,
          createdAt: 30,
          updatedAt: 40,
        },
        {
          storageId: mobile,
          sortOrder: 2,
          isActive: true,
          createdAt: 30,
          updatedAt: 40,
        },
      ],
      isActive: options.active ?? true,
      sortOrder: 2,
      updatedBy: "private-admin-label",
      createdAt: 30,
      updatedAt: 40,
    });
  });
}

describe("canonical Upcoming Event query", () => {
  it("uses landingImageAssets without merging duplicate legacy content", async () => {
    const t = convexTest(schema, convexModules);
    await seedLegacyEvent(t, "Canonical Event");
    await seedCanonicalEvent(t);

    const rows = await t.query(api.landingAssets.listUpcomingEventPublic, {});

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: "canonical-event",
      title: "Canonical Event",
      subtitle: "Canonical subtitle",
      desktopImageUrl: expect.any(String),
      mobileImageUrl: expect.any(String),
      isActive: true,
      order: 2,
      actionUrl: null,
      updatedAt: 40,
    });
    expect(JSON.stringify(rows)).not.toMatch(/private-admin-label|updatedBy|storageId|_id/);
  });

  it("uses the deterministic legacy fallback only when canonical rows are truly empty", async () => {
    const emptyCanonical = convexTest(schema, convexModules);
    await seedLegacyEvent(emptyCanonical);
    const fallback = await emptyCanonical.query(api.landingAssets.listUpcomingEventPublic, {});
    expect(fallback).toHaveLength(1);
    expect(fallback[0]).toMatchObject({
      id: "legacy-community:legacy-event",
      title: "Legacy Event",
      desktopImageUrl: expect.any(String),
      mobileImageUrl: expect.any(String),
      order: 9,
      actionUrl: "/jadwal",
    });

    const inactiveCanonical = convexTest(schema, convexModules);
    await seedLegacyEvent(inactiveCanonical);
    await seedCanonicalEvent(inactiveCanonical, { active: false });
    expect(await inactiveCanonical.query(api.landingAssets.listUpcomingEventPublic, {})).toEqual([]);
  });
});
