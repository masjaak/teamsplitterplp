import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";

describe("signed user presence", () => {
  it("does not write an unchanged user seen within 15 minutes, but syncs identity changes and old presence", async () => {
    const t = convexTest(schema, convexModules);
    const member = t.withIdentity({ subject: "user_presence_test", issuer: "https://clerk.test" });
    const created = await member.mutation(anyApi.signedUsers.upsertCurrentUserSeen, { displayName: "Member A" });
    const read = () => t.run(async (ctx) => ctx.db.get(created.id));
    const first = await read();
    await member.mutation(anyApi.signedUsers.upsertCurrentUserSeen, { displayName: "Member A" });
    expect(await read()).toEqual(first);
    await member.mutation(anyApi.signedUsers.upsertCurrentUserSeen, { displayName: "Member B" });
    expect(await read()).toMatchObject({ displayName: "Member B" });
    await t.run(async (ctx) => ctx.db.patch(created.id, { lastSeenAt: Date.now() - 16 * 60_000 }));
    await member.mutation(anyApi.signedUsers.upsertCurrentUserSeen, { displayName: "Member B" });
    expect((await read())?.lastSeenAt).toBeGreaterThan(Date.now() - 60_000);
  });
});
