import { describe, expect, it, vi } from "vitest";
import {
  isSupabaseDevAnalyticsEnabled,
  recordSupabaseDevAnalyticsEvent,
} from "./plp-supabase-analytics-events";

const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_PLP_SUPABASE_ANALYTICS_EVENTS: "true",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_testfixture",
};

const event = {
  eventType: "landing_view" as const,
  path: "/",
  referrer: "https://example.test/",
  anonymousSessionId: "session-fixture",
  eventId: "landing_view:session-fixture:/",
};

describe("Supabase DEV analytics event adapter", () => {
  it("is disabled outside explicit staging and analytics opt-in", () => {
    expect(isSupabaseDevAnalyticsEnabled(env)).toBe(true);
    expect(
      isSupabaseDevAnalyticsEnabled({
        ...env,
        VITE_PLP_SUPABASE_ANALYTICS_EVENTS: undefined,
      }),
    ).toBe(false);
    expect(
      isSupabaseDevAnalyticsEnabled({
        ...env,
        VITE_PLP_RUNTIME_ENVIRONMENT: "production",
      }),
    ).toBe(false);
  });

  it("sends only event fields and lets the database derive Clerk identity", async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, duplicate: false }),
    })) as unknown as typeof fetch;

    await expect(
      recordSupabaseDevAnalyticsEvent(env, event, "clerk-session-jwt", fetcher),
    ).resolves.toEqual({ ok: true, duplicate: false });
    const [url, init] = vi.mocked(fetcher).mock.calls[0];
    expect(String(url)).toBe(
      "https://rlbyswuwtbhssbicgeao.supabase.co/rest/v1/rpc/plp_record_analytics_event_v1",
    );
    expect(init?.headers).toEqual({
      apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY,
      Authorization: "Bearer clerk-session-jwt",
      "Content-Type": "application/json",
      accept: "application/json",
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      p_event_type: "landing_view",
      p_path: "/",
      p_referrer: "https://example.test/",
      p_anonymous_session_id: "session-fixture",
      p_event_id: "landing_view:session-fixture:/",
    });
    expect(String(init?.body)).not.toContain("clerkUserId");
  });

  it("accepts anonymous views and rejects RPC errors or private response fields", async () => {
    const anonymous = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, duplicate: true }),
    })) as unknown as typeof fetch;
    await expect(recordSupabaseDevAnalyticsEvent(env, event, null, anonymous)).resolves.toEqual({
      ok: true,
      duplicate: true,
    });
    expect(vi.mocked(anonymous).mock.calls[0][1]?.headers).not.toHaveProperty("Authorization");

    const failure = vi.fn(async () => ({ ok: false, status: 503 })) as unknown as typeof fetch;
    await expect(recordSupabaseDevAnalyticsEvent(env, event, null, failure)).rejects.toThrow(
      /HTTP 503/,
    );

    const privateResponse = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, duplicate: false, clerkUserId: "must-not-leak" }),
    })) as unknown as typeof fetch;
    await expect(
      recordSupabaseDevAnalyticsEvent(env, event, null, privateResponse),
    ).rejects.toThrow();
  });

  it("accepts signed app-open events through the same RPC contract", async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, duplicate: false }),
    })) as unknown as typeof fetch;
    await recordSupabaseDevAnalyticsEvent(
      env,
      { eventType: "app_open", path: "/home", eventId: "app_open:session-fixture:/home" },
      "clerk-session-jwt",
      fetcher,
    );
    expect(JSON.parse(String(vi.mocked(fetcher).mock.calls[0][1]?.body))).toMatchObject({
      p_event_type: "app_open",
      p_path: "/home",
    });
  });
});
