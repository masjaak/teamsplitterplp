import { beforeEach, describe, expect, it, vi } from "vitest";

const realtime = vi.hoisted(() => {
  const channel = { on: vi.fn(), subscribe: vi.fn() };
  const client = { channel: vi.fn(), removeChannel: vi.fn() };
  return { channel, client, createClient: vi.fn() };
});

vi.mock("@supabase/supabase-js", () => ({ createClient: realtime.createClient }));

import {
  getSupabaseDevPublicLandingStats,
  subscribeToSupabaseDevPublicLandingStats,
  useSupabaseDevPublicLandingStats,
} from "./plp-supabase-public-landing-stats";

const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_PLP_SUPABASE_LANDING_STATS: "true",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_testfixture",
};

const stats = {
  signedInMembersCount: 995,
  uniqueCitiesCount: 89,
  activeRoomCount: 2,
  activeRoomLabel: "Jumat Malam",
  seasonCount: 8,
  updatedAt: 1_791_550_881_430,
};

describe("Supabase DEV public landing stats adapter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    realtime.channel.on.mockReturnValue(realtime.channel);
    realtime.channel.subscribe.mockReturnValue(realtime.channel);
    realtime.client.channel.mockReturnValue(realtime.channel);
    realtime.client.removeChannel.mockResolvedValue("ok");
    realtime.createClient.mockReturnValue(realtime.client);
  });

  it("reads only the bounded public aggregate from the landing-stats RPC", async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => stats,
    })) as unknown as typeof fetch;

    await expect(getSupabaseDevPublicLandingStats(env, fetcher)).resolves.toEqual(stats);
    const [url, init] = vi.mocked(fetcher).mock.calls[0];
    expect(String(url)).toBe(
      "https://rlbyswuwtbhssbicgeao.supabase.co/rest/v1/rpc/plp_public_landing_stats_v1",
    );
    expect(init?.headers).toEqual({
      apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY,
      "Content-Type": "application/json",
      accept: "application/json",
    });
    expect(init?.body).toBe("{}");
    expect(init?.cache).toBe("no-store");
  });

  it("requires an explicit staging opt-in and the pinned DEV project", async () => {
    const fetcher = vi.fn() as unknown as typeof fetch;
    expect(
      useSupabaseDevPublicLandingStats({
        ...env,
        VITE_PLP_SUPABASE_LANDING_STATS: undefined,
      }),
    ).toBe(false);
    await expect(
      getSupabaseDevPublicLandingStats(
        {
          ...env,
          VITE_PLP_RUNTIME_ENVIRONMENT: "production",
        },
        fetcher,
      ),
    ).rejects.toThrow(/staging opt-in/);
    await expect(
      getSupabaseDevPublicLandingStats(
        {
          ...env,
          VITE_SUPABASE_URL: "https://production-project.supabase.co",
        },
        fetcher,
      ),
    ).rejects.toThrow(/wrong project/);
    expect(vi.mocked(fetcher)).not.toHaveBeenCalled();
  });

  it("rejects private fields, malformed values, and non-JSON errors", async () => {
    const privateField = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ...stats, signedUsers: [{ clerkUserId: "private" }] }),
    })) as unknown as typeof fetch;
    await expect(getSupabaseDevPublicLandingStats(env, privateField)).rejects.toThrow();

    const malformed = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ...stats, activeRoomCount: -1 }),
    })) as unknown as typeof fetch;
    await expect(getSupabaseDevPublicLandingStats(env, malformed)).rejects.toThrow();

    const unavailable = vi.fn(async () => ({ ok: false, status: 503 })) as unknown as typeof fetch;
    await expect(getSupabaseDevPublicLandingStats(env, unavailable)).rejects.toThrow(/HTTP 503/);
  });

  it("invalidates from the safe realtime stream and removes its channel", async () => {
    const onChange = vi.fn();
    const stop = subscribeToSupabaseDevPublicLandingStats(env, onChange);
    await vi.waitFor(() => expect(realtime.createClient).toHaveBeenCalledOnce());
    expect(realtime.client.channel).toHaveBeenCalledWith("plp-public-landing-stats");
    expect(realtime.channel.on).toHaveBeenCalledWith(
      "postgres_changes",
      { event: "*", schema: "public", table: "plp_public_landing_stats_stream_v1" },
      onChange,
    );
    const handleStatus = realtime.channel.subscribe.mock.calls[0][0];
    handleStatus("SUBSCRIBED");
    handleStatus("SUBSCRIBED");
    realtime.channel.on.mock.calls[0][2]({ eventType: "UPDATE" });
    expect(onChange).toHaveBeenCalledTimes(3);
    stop?.();
    expect(realtime.client.removeChannel).toHaveBeenCalledWith(realtime.channel);
  });

  it("does not create a realtime channel when the staging flag is off", () => {
    expect(
      subscribeToSupabaseDevPublicLandingStats(
        {
          ...env,
          VITE_PLP_SUPABASE_LANDING_STATS: undefined,
        },
        vi.fn(),
      ),
    ).toBeUndefined();
    expect(realtime.createClient).not.toHaveBeenCalled();
  });
});
