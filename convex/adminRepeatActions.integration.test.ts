import { anyApi } from "convex/server";
import { convexTest } from "convex-test";
import { expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestSuperadmin } from "./test_admin_helpers";

const adminToken = "repeat-actions-admin-token";

it("treats removing an already removed badge as done", async () => {
  const t = convexTest(schema, convexModules);
  const id = await t.run(async (ctx) => {
    await createTestSuperadmin(ctx, adminToken);
    return await ctx.db.insert("playerBadges", {
      nicknameNorm: "uji",
      label: "MVP",
      tier: "mvp",
      createdAt: 1,
    });
  });
  await t.mutation(anyApi.player_badges.removePlayerBadge, { adminToken, id });
  await expect(
    t.mutation(anyApi.player_badges.removePlayerBadge, { adminToken, id }),
  ).resolves.toBeNull();
});
