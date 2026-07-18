import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";
import { convexModules } from "../test.setup";

describe("analytics identity attribution", () => {
  it("ignores a fake client ID and stores the authenticated server subject", async () => {
    const t = convexTest(schema, convexModules);
    const signedIn = t.withIdentity({
      subject: "server-authenticated-subject",
      issuer: "https://clerk.test",
    });

    await signedIn.mutation(api.analytics.recordEvent, {
      eventType: "app_open",
      path: "/home",
      clerkUserId: "spoofed-client-subject",
      eventId: "signed-in-event",
    });
    const rows = await t.run((ctx) => ctx.db.query("analyticsEvents").collect());

    expect(rows).toHaveLength(1);
    expect(rows[0].clerkUserId).toBe("server-authenticated-subject");
    expect(JSON.stringify(rows)).not.toContain("spoofed-client-subject");
  });

  it("keeps signed-out public events anonymous even when a fake ID is supplied", async () => {
    const t = convexTest(schema, convexModules);
    await t.mutation(api.analytics.recordEvent, {
      eventType: "landing_view",
      path: "/",
      clerkUserId: "spoofed-anonymous-subject",
      anonymousSessionId: "anonymous-session",
      eventId: "anonymous-event",
    });
    const rows = await t.run((ctx) => ctx.db.query("analyticsEvents").collect());

    expect(rows).toHaveLength(1);
    expect(rows[0].clerkUserId).toBeUndefined();
    expect(rows[0].anonymousSessionId).toBe("anonymous-session");
    expect(JSON.stringify(rows)).not.toContain("spoofed-anonymous-subject");
  });

  it("preserves event validation and idempotent recording", async () => {
    const t = convexTest(schema, convexModules);
    const event = { eventType: "landing_view" as const, path: "/", eventId: "same-event" };
    await expect(t.mutation(api.analytics.recordEvent, event)).resolves.toEqual({
      ok: true,
      duplicate: false,
    });
    await expect(t.mutation(api.analytics.recordEvent, event)).resolves.toEqual({
      ok: true,
      duplicate: true,
    });
    await expect(
      t.mutation(api.analytics.recordEvent, {
        ...event,
        eventId: "invalid-event",
        eventType: "arbitrary" as "landing_view",
      }),
    ).rejects.toThrow();
  });
});
