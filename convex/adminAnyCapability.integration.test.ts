import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import * as auth from "./admin_auth";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin, createTestSuperadmin } from "./test_admin_helpers";

const capabilities = ["tournament_management", "bracket_match"];
function createTest() { return convexTest(schema, convexModules); }
type Test = ReturnType<typeof createTest>;
// Namespace lookup permits a runtime RED before the helper exists.
const guard = (t: Test, token: string | undefined, requested = capabilities) =>
  t.run(ctx => (auth as any).requireAdminAnyCapability(ctx, token, requested));

describe("shared admin capability guard", () => {
  it.each([["tournament_management"], ["bracket_match"], capabilities, ["superadmin"]].map(grants => ({ grants })))("admits each explicit grant $grants and returns the bound session", async ({ grants }) => {
    const t = createTest(); const token = "shared-capability-session";
    await t.run(async ctx => {
      if (grants[0] === "superadmin") await createTestSuperadmin(ctx, token, { label: "Shared Actor" });
      else await createTestAdmin(ctx, token, grants, { label: "Shared Actor" });
    });
    const result = await guard(t, token);
    const session = await t.run(ctx => ctx.db.query("adminSessions").withIndex("by_token", q => q.eq("token", token)).unique());
    expect(result.session).toMatchObject({ _id: session!._id, adminId: session!.adminId, label: "Shared Actor" });
    expect(result.adminId).toBe(session!.adminId);
  });
  it("rejects unrelated access without borrowing a different superadmin", async () => {
    const t = createTest(); const token = "shared-capability-denied";
    await t.run(async ctx => { await createTestAdmin(ctx, token, ["hermes_ops"]); await createTestSuperadmin(ctx, "shared-other-superadmin"); });
    await expect(guard(t, token)).rejects.toThrow("Tidak memiliki izin 'tournament_management' atau 'bracket_match'.");
    await expect(t.run(ctx => auth.requireAdminCapability(ctx, token, "bracket_match"))).rejects.toThrow("Tidak memiliki izin 'bracket_match'.");
  });
  it.each([false, true])("fails closed for an empty requested list (superadmin=%s)", async superadmin => {
    const t = createTest(); const token = "shared-capability-empty";
    await t.run(ctx => superadmin ? createTestSuperadmin(ctx, token) : createTestAdmin(ctx, token, capabilities));
    await expect(guard(t, token, [])).rejects.toThrow("Kapabilitas admin wajib ditentukan.");
  });
  it.each(["missing", "short", "expired", "corrupt", "detached", "missing-access", "duplicate-access", "pending", "disabled"])("preserves session error codes for %s", async state => {
    const t = createTest(); const token = "shared-invalid-session";
    if (state !== "missing" && state !== "short") await t.run(async ctx => {
      await createTestAdmin(ctx, token, capabilities);
      const session = (await ctx.db.query("adminSessions").collect())[0];
      const access = (await ctx.db.query("adminAccess").collect())[0];
      if (state === "expired") await ctx.db.patch(session._id, { expiresAt: 0 });
      if (state === "corrupt") await ctx.db.patch(session._id, { expiresAt: Number.NaN });
      if (state === "detached") await ctx.db.patch(session._id, { adminId: undefined });
      if (state === "missing-access") await ctx.db.delete(access._id);
      if (state === "duplicate-access") {
        const { _id, _creationTime, ...row } = access; await ctx.db.insert("adminAccess", row);
      }
      if (state === "pending" || state === "disabled") await ctx.db.patch(access._id, { status: state });
      await createTestSuperadmin(ctx, "shared-invalid-other-admin");
    });
    await expect(guard(t, state === "short" ? "short" : token)).rejects.toMatchObject({
      data: { code: state === "expired" ? "ADMIN_SESSION_EXPIRED" : "ADMIN_SESSION_INVALID", message: "Akses admin ditolak." },
    });
  });
});
