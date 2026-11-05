import { describe, expect, it } from "vitest";
import { anyApi } from "convex/server";
import { convexTest } from "convex-test";
import schema from "./schema";
import { convexModules } from "./test.setup";

const groupId = "120363404273588697@g.us";
const secret = "synthetic-hermes-secret";

describe("group-specific hygiene ledger", () => {
  it("requires an enabled, authenticated and explicitly configured group", async () => {
    const t = convexTest(schema, convexModules);
    const old = { ...process.env };
    process.env.HERMES_HEARTBEAT_SECRET = secret;
    process.env.PLP_HERMES_INVENTORY_ENABLED = "true";
    process.env.PLP_HERMES_NGOBROL_JID = groupId;
    const entry = { normalizedPhone: "628123456789", state: "HELD", updatedAt: Date.now() };
    try {
      await expect(t.action(anyApi.hermesOnboarding.syncMembershipHygieneCases, { secret: "wrong", groupId, cases: [entry] })).rejects.toThrow();
      await expect(t.action(anyApi.hermesOnboarding.syncMembershipHygieneCases, { secret, groupId: "120363999999999999@g.us", cases: [entry] })).rejects.toThrow();
      await expect(t.action(anyApi.hermesOnboarding.syncMembershipHygieneCases, { secret, groupId, cases: [{ ...entry, normalizedPhone: "628123456789@lid" }] })).rejects.toThrow();
      await expect(t.action(anyApi.hermesOnboarding.syncMembershipHygieneCases, { secret, groupId, cases: [entry] })).resolves.toMatchObject({ synced: 1 });
      await expect(t.action(anyApi.hermesOnboarding.listMembershipHygieneCases, { secret, groupId })).resolves.toMatchObject({ complete: true, cases: [entry] });
      delete process.env.PLP_HERMES_INVENTORY_ENABLED;
      await expect(t.action(anyApi.hermesOnboarding.listMembershipHygieneCases, { secret, groupId })).rejects.toThrow();
    } finally {
      for (const key of ["HERMES_HEARTBEAT_SECRET", "PLP_HERMES_INVENTORY_ENABLED", "PLP_HERMES_NGOBROL_JID"]) {
        if (old[key] === undefined) delete process.env[key]; else process.env[key] = old[key];
      }
    }
  });

  it("does not overwrite a newer case with a stale retry", async () => {
    const t = convexTest(schema, convexModules);
    const old = { ...process.env };
    process.env.HERMES_HEARTBEAT_SECRET = secret;
    process.env.PLP_HERMES_INVENTORY_ENABLED = "true";
    process.env.PLP_HERMES_NGOBROL_JID = groupId;
    const now = Date.now();
    try {
      await t.action(anyApi.hermesOnboarding.syncMembershipHygieneCases, { secret, groupId, cases: [{ normalizedPhone: "628123456789", state: "HELD", updatedAt: now }] });
      await t.action(anyApi.hermesOnboarding.syncMembershipHygieneCases, { secret, groupId, cases: [{ normalizedPhone: "628123456789", state: "SOUNDED", updatedAt: now - 1 }] });
      const result = await t.action(anyApi.hermesOnboarding.listMembershipHygieneCases, { secret, groupId });
      expect(result.cases).toHaveLength(1);
      expect(result.cases[0].state).toBe("HELD");
    } finally {
      for (const key of ["HERMES_HEARTBEAT_SECRET", "PLP_HERMES_INVENTORY_ENABLED", "PLP_HERMES_NGOBROL_JID"]) {
        if (old[key] === undefined) delete process.env[key]; else process.env[key] = old[key];
      }
    }
  });

  it("preserves legacy unscoped rows without assigning them to either group", async () => {
    const t = convexTest(schema, convexModules);
    const old = { ...process.env };
    process.env.HERMES_HEARTBEAT_SECRET = secret;
    process.env.PLP_HERMES_INVENTORY_ENABLED = "true";
    process.env.PLP_HERMES_NGOBROL_JID = groupId;
    const normalizedPhone = "628123456789";
    try {
      await t.run(async (ctx) => {
        await ctx.db.insert("hermesMembershipHygieneCases", {
          agentId: "plp-hermes",
          normalizedPhone,
          state: "HELD",
          holdReason: "member_tag_unavailable",
          manualHold: false,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
      });
      await expect(t.action(anyApi.hermesOnboarding.listMembershipHygieneCases, { secret, groupId }))
        .resolves.toMatchObject({ complete: true, cases: [], legacyUnscopedPhones: [normalizedPhone] });
      await t.action(anyApi.hermesOnboarding.syncMembershipHygieneCases, {
        secret,
        groupId,
        cases: [{ normalizedPhone, state: "HELD", updatedAt: Date.now() }],
      });
      await expect(t.action(anyApi.hermesOnboarding.listMembershipHygieneCases, { secret, groupId }))
        .resolves.toMatchObject({ complete: true, cases: [{ normalizedPhone, state: "HELD" }] });
      const rows = await t.run((ctx) => ctx.db.query("hermesMembershipHygieneCases").collect());
      expect(rows).toHaveLength(2);
      expect(rows.find((row) => !row.groupId)).toMatchObject({ state: "HELD", holdReason: "member_tag_unavailable" });
    } finally {
      for (const key of ["HERMES_HEARTBEAT_SECRET", "PLP_HERMES_INVENTORY_ENABLED", "PLP_HERMES_NGOBROL_JID"]) {
        if (old[key] === undefined) delete process.env[key]; else process.env[key] = old[key];
      }
    }
  });
});
