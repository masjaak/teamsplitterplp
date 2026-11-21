import { afterEach, describe, expect, it, vi } from "vitest";

const realtime = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: realtime.createClient }));

import {
  fetchSupabaseDevPublicDistributionCity,
  fetchSupabaseDevPublicDistributionMap,
  isSupabaseDevPublicDistributionMapEnabled,
  subscribeToSupabaseDevPublicDistributionMap,
  type PublicDistributionMapEnv,
} from "./plp-supabase-public-distribution";

const env: PublicDistributionMapEnv = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_SUPABASE_PUBLIC_DISTRIBUTION_MAP: "true",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_map_test",
};

const live = {
  sourceVersion: "census-v2",
  sourceFingerprint: "census-v2:fixture",
  generatedAt: 20,
  latestSourceUpdatedAt: 19,
  totalMembers: 1,
  totalCities: 1,
  totalProvinces: 1,
  verifiedMemberCount: 1,
  missingLocationCount: 0,
  rawOnlyLocationCount: 0,
  unresolvedLocationCount: 0,
  cities: [
    {
      city: "Bandung",
      province: "Jawa Barat",
      cityId: "ID-JB:bandung",
      provinceId: "ID-JB",
      locationId: "ID-JB:bandung",
      count: 1,
      lat: -6.9,
      lng: 107.6,
      resolved: true,
      approx: false,
      members: [],
    },
  ],
  provinces: [{ province: "Jawa Barat", provinceId: "ID-JB", count: 1 }],
};

describe("Supabase DEV public distribution map adapter", () => {
  afterEach(() => realtime.createClient.mockReset());

  it("fetches canonical live aggregates with only the publishable key", async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ live, previousData: null }),
    })) as unknown as typeof fetch;

    await expect(fetchSupabaseDevPublicDistributionMap(env, fetcher)).resolves.toEqual({
      live,
      previousData: null,
    });
    const [url, init] = vi.mocked(fetcher).mock.calls[0];
    expect(String(url)).toBe(
      "https://rlbyswuwtbhssbicgeao.supabase.co/functions/v1/plp-public-distribution?view=summary",
    );
    expect(init?.headers).toEqual({
      apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY,
      accept: "application/json",
    });
    expect(JSON.stringify(init)).not.toContain("service_role");
  });

  it("validates the safe city drilldown contract and encodes canonical location ids", async () => {
    const city = {
      status: "complete",
      city: "Bandung",
      province: "Jawa Barat",
      aggregateCount: 1,
      members: ["Alpha"],
      visibleMemberCount: 1,
      unresolvedMemberCount: 0,
      consistencyStatus: "complete",
      snapshotVersion: "census-v2",
      sourceFingerprint: "census-v2:fixture",
    };
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => city,
    })) as unknown as typeof fetch;

    await expect(
      fetchSupabaseDevPublicDistributionCity(
        env,
        { cityKey: "Bandung", provinceKey: "Jawa Barat", locationId: "ID-JB:bandung" },
        fetcher,
      ),
    ).resolves.toEqual(city);
    expect(String(vi.mocked(fetcher).mock.calls[0][0])).toContain("locationId=ID-JB%3Abandung");

    const unsafeFetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ...city, email: "private@example.com" }),
    })) as unknown as typeof fetch;
    await expect(
      fetchSupabaseDevPublicDistributionCity(env, { cityKey: "Bandung" }, unsafeFetcher),
    ).rejects.toThrow(/invalid/);
  });

  it("requires an explicit staging-only flag and the pinned DEV project", async () => {
    expect(isSupabaseDevPublicDistributionMapEnabled(env)).toBe(true);
    expect(
      isSupabaseDevPublicDistributionMapEnabled({
        ...env,
        VITE_PLP_RUNTIME_ENVIRONMENT: "production",
      }),
    ).toBe(false);
    expect(
      isSupabaseDevPublicDistributionMapEnabled({
        ...env,
        VITE_PLP_SUPABASE_PUBLIC_DISTRIBUTION_MAP: "false",
      }),
    ).toBe(false);

    const fetcher = vi.fn() as unknown as typeof fetch;
    await expect(
      fetchSupabaseDevPublicDistributionMap(
        { ...env, VITE_SUPABASE_URL: "https://suvtgnqkjbafvaqcnpes.supabase.co" },
        fetcher,
      ),
    ).rejects.toThrow(/pinned Supabase DEV/);
    expect(vi.mocked(fetcher)).not.toHaveBeenCalled();
  });

  it("invalidates on realtime subscription status changes and removes its channel", () => {
    const onChange = vi.fn();
    const removeChannel = vi.fn();
    let channel: { on: ReturnType<typeof vi.fn> };
    const subscribe = vi.fn((callback: (status: string) => void) => {
      callback("SUBSCRIBED");
      callback("CHANNEL_ERROR");
      callback("CLOSED");
      return channel;
    });
    channel = { on: vi.fn(() => ({ subscribe })) };
    realtime.createClient.mockReturnValue({
      channel: vi.fn(() => channel),
      removeChannel,
    });

    const cleanup = subscribeToSupabaseDevPublicDistributionMap(env, onChange);
    expect(onChange).toHaveBeenCalledTimes(3);
    expect(channel.on).toHaveBeenCalledWith(
      "postgres_changes",
      expect.objectContaining({
        event: "UPDATE",
        schema: "public",
        table: "plp_public_distribution_invalidation_v1",
        filter: "id=eq.current",
      }),
      expect.any(Function),
    );
    cleanup?.();
    expect(removeChannel).toHaveBeenCalledWith(channel);
  });
});
