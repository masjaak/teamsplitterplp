import { describe, expect, it, vi } from "vitest";
import {
  listSupabaseDevRooms,
  useSupabaseDevRooms,
  validatedDevConfig,
} from "./plp-supabase-public-rooms";

const config = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_testfixture",
};

const row = {
  convex_id: "room_123",
  room_code: "S4",
  title: "Test Room",
  status: "Open",
  match_time: "20:00",
  registration_deadline: "19:00",
  max_players: 10,
  closed_message: "",
  match_at: null,
  registration_deadline_at: null,
  timezone_label: "WIB",
  team_join_enabled_effective: true,
  valid_player_count: 4,
  created_at_ms: 1761000000000,
  updated_at_ms: 1761001000000,
};

describe("PLP Supabase DEV public room read adapter", () => {
  it("rejects production, unscoped or Convex fallback modes", () => {
    expect(useSupabaseDevRooms(config)).toBe(true);
    expect(useSupabaseDevRooms({ ...config, VITE_PLP_RUNTIME_ENVIRONMENT: "production" })).toBe(false);
    expect(useSupabaseDevRooms({ ...config, VITE_PLP_RUNTIME_ENVIRONMENT: undefined })).toBe(false);
    expect(useSupabaseDevRooms({ ...config, VITE_PLP_BACKEND_SOURCE: "convex" })).toBe(false);
  });

  it("locks the endpoint to the pinned Supabase DEV project", () => {
    expect(() => validatedDevConfig({ ...config, VITE_SUPABASE_URL: "https://suvtgnqkjbafvaqcnpes.supabase.co" })).toThrow(/wrong project/);
    expect(() => validatedDevConfig({ ...config, VITE_SUPABASE_PUBLISHABLE_KEY: undefined })).toThrow(/Missing/);
    expect(validatedDevConfig(config).endpoint).toBe("https://rlbyswuwtbhssbicgeao.supabase.co/rest/v1/plp_public_rooms_v1");
  });

  it("reads only public room fields via the publishable key", async () => {
    const request = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok: true,
      json: async () => [row],
      status: 200,
    }));
    const rooms = await listSupabaseDevRooms(config, request as unknown as typeof fetch);
    expect(rooms).toEqual([{
      _id: "room_123",
      roomCode: "S4",
      title: "Test Room",
      status: "Open",
      matchTime: "20:00",
      registrationDeadline: "19:00",
      maxPlayers: 10,
      closedMessage: "",
      matchAt: undefined,
      registrationDeadlineAt: undefined,
      timezoneLabel: "WIB",
      teamJoinEnabledEffective: true,
      validPlayerCount: 4,
      createdAt: 1761000000000,
      updatedAt: 1761001000000,
      ogImageUrl: null,
    }]);
    const [url, init] = request.mock.calls[0];
    expect(String(url)).toContain("plp_public_rooms_v1");
    expect(init?.headers).toEqual({ apikey: config.VITE_SUPABASE_PUBLISHABLE_KEY, accept: "application/json" });
    expect(JSON.stringify(init)).not.toContain("service_role");
  });

  it("refuses invalid or privileged responses", async () => {
    const malicious = { ...row, max_players: "ten" };
    await expect(listSupabaseDevRooms(config, vi.fn(async () => ({
      ok: true, json: async () => [malicious], status: 200,
    })) as unknown as typeof fetch)).rejects.toThrow();
    await expect(listSupabaseDevRooms(config, vi.fn(async () => ({
      ok: false, status: 401, json: async () => ({ token: "secret" }),
    })) as unknown as typeof fetch)).rejects.toThrow("HTTP 401");
  });
});
