import { describe, expect, it, vi } from "vitest";
import {
  isSupabaseDevRoomsEnabled,
  listSupabaseDevRooms,
  listActiveSupabaseDevRooms,
  getLatestActiveSupabaseDevRoom,
  getSupabaseDevRoomByCode,
  listSupabaseDevRoomPlayers,
  sortSupabaseDevRooms,
  submitSupabaseDevPlayerToRoom,
  useSupabaseDevPortalStatus,
  useSupabaseDevRoomRegistration,
  useSupabaseDevRooms,
  validatedDevConfig,
} from "./plp-supabase-public-rooms";
import { isSupabaseDevRoomsRoute } from "./plp-supabase-public-rooms-config";

const config = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_testfixture",
};

const playerRow = {
  convex_id: "player_123",
  room_id: "room_123",
  room_code: "S4",
  name: "Guest Player",
  nickname: "Guest Player",
  main_role: "Midlaner",
  secondary_role: "",
  rank: "Epic",
  rank_stars: null,
  status: "Ready",
  is_valid: true,
  team_name: null,
  assigned_role: null,
  mood: "Santai aja",
  registered_team_name: null,
  is_captain: null,
  created_at_ms: 1761000000000,
  updated_at_ms: 1761001000000,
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
  it("owns only /jadwal for the explicit DEV runtime", () => {
    expect(isSupabaseDevRoomsEnabled(config)).toBe(true);
    expect(isSupabaseDevRoomsRoute(config, "/jadwal")).toBe(true);
    expect(isSupabaseDevRoomsRoute(config, "/profile")).toBe(false);
    expect(
      isSupabaseDevRoomsRoute({ ...config, VITE_PLP_RUNTIME_ENVIRONMENT: "production" }, "/jadwal"),
    ).toBe(false);
    expect(
      isSupabaseDevRoomsRoute({ ...config, VITE_PLP_BACKEND_SOURCE: "supabase_dev_admin" }, "/jadwal"),
    ).toBe(false);
  });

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

  it("enables writes only with a separate explicit staging opt-in", () => {
    expect(useSupabaseDevRoomRegistration({ ...config, VITE_PLP_SUPABASE_ROOM_REGISTRATION: "true" })).toBe(true);
    expect(useSupabaseDevRoomRegistration(config)).toBe(false);
    expect(useSupabaseDevRoomRegistration({ ...config, VITE_PLP_RUNTIME_ENVIRONMENT: "production", VITE_PLP_SUPABASE_ROOM_REGISTRATION: "true" })).toBe(false);
  });

  it("keeps portal reads on Convex until the matching settings writer is enabled", () => {
    expect(useSupabaseDevPortalStatus(config)).toBe(false);
    expect(useSupabaseDevPortalStatus({ ...config, VITE_PLP_SUPABASE_PORTAL_STATUS: "true" })).toBe(true);
    expect(useSupabaseDevPortalStatus({ ...config, VITE_PLP_RUNTIME_ENVIRONMENT: "production", VITE_PLP_SUPABASE_PORTAL_STATUS: "true" })).toBe(false);
  });

  it("reads only the sanitized public roster shape", async () => {
    const request = vi.fn(async () => ({ ok: true, status: 200, json: async () => [playerRow] })) as unknown as typeof fetch;
    const players = await listSupabaseDevRoomPlayers(config, "S4", request);
    expect(players).toEqual([{
      _id: "player_123",
      roomId: "room_123",
      roomCode: "S4",
      name: "Guest Player",
      nickname: "Guest Player",
      mainRole: "Midlaner",
      secondaryRole: "",
      rank: "Epic",
      rankStars: undefined,
      status: "Ready",
      isValid: true,
      teamName: undefined,
      assignedRole: undefined,
      mood: "Santai aja",
      registeredTeamName: undefined,
      isCaptain: undefined,
      createdAt: 1761000000000,
      updatedAt: 1761001000000,
    }]);
    const [url, init] = vi.mocked(request).mock.calls[0];
    expect(String(url)).toContain("plp_public_room_players_v1");
    expect(String(url)).toContain("room_code=eq.S4");
    expect(init?.headers).toEqual({ apikey: config.VITE_SUPABASE_PUBLISHABLE_KEY, accept: "application/json" });
    expect(JSON.stringify(init)).not.toContain("service_role");
  });

  it("submits a room registration with a Clerk token but no client identity", async () => {
    const writeConfig = { ...config, VITE_PLP_SUPABASE_ROOM_REGISTRATION: "true" };
    const request = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ id: "player_123", roomCode: "S4" }) })) as unknown as typeof fetch;
    const result = await submitSupabaseDevPlayerToRoom(writeConfig, {
      roomCode: "S4",
      name: "Guest Player",
      nickname: "Guest Player",
      mainRole: "Midlaner",
      secondaryRole: "",
      rank: "Epic",
      status: "Ready",
      mood: "Santai aja",
    }, "clerk-session-jwt", request);
    expect(result).toEqual({ id: "player_123", roomCode: "S4" });
    const [url, init] = vi.mocked(request).mock.calls[0];
    expect(String(url)).toContain("/rpc/plp_submit_player_to_room_v1");
    expect(init?.headers).toMatchObject({
      apikey: config.VITE_SUPABASE_PUBLISHABLE_KEY,
      Authorization: "Bearer clerk-session-jwt",
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      p_room_code: "S4",
      p_name: "Guest Player",
      p_nickname: "Guest Player",
      p_main_role: "Midlaner",
      p_secondary_role: "",
      p_rank: "Epic",
      p_rank_stars: null,
      p_status: "Ready",
      p_mood: "Santai aja",
    });
    expect(String(init?.body)).not.toContain("clerkUserId");
  });

  it("does not send a bearer identity for an anonymous registration", async () => {
    const request = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ id: "player_123", roomCode: "S4" }) })) as unknown as typeof fetch;
    await submitSupabaseDevPlayerToRoom({ ...config, VITE_PLP_SUPABASE_ROOM_REGISTRATION: "true" }, {
      roomCode: "S4", name: "Guest", nickname: "Guest", mainRole: "Midlaner",
      rank: "Epic", status: "Ready",
    }, null, request);
    expect(vi.mocked(request).mock.calls[0][1]?.headers).toEqual({
      apikey: config.VITE_SUPABASE_PUBLISHABLE_KEY,
      "Content-Type": "application/json",
      accept: "application/json",
    });
  });
});

describe("Supabase DEV room-query behavior parity", () => {
  const fixtures = [
    { ...row, convex_id: "id_z", room_code: "zz9999", status: "Finished", created_at_ms: 300 },
    { ...row, convex_id: "id_c", room_code: "cc3333", status: "Closed", created_at_ms: 200 },
    { ...row, convex_id: "id_a", room_code: "aa1111", status: "Open", created_at_ms: 200 },
    { ...row, convex_id: "id_o", room_code: "oo1111", status: "Archived", created_at_ms: 50 },
  ];
  const fetchFixtures = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
    ok: true, status: 200, json: async () => fixtures,
  })) as unknown as typeof fetch;

  it("uses Open and Closed as active, excluding Finished and Archived", async () => {
    const live = await listActiveSupabaseDevRooms(config, fetchFixtures);
    expect(live.map(x => x.roomCode)).toEqual(["aa1111", "cc3333"]);
  });

  it("picks newest active room and matches Convex room-code tie-break", async () => {
    const newest = await getLatestActiveSupabaseDevRoom(config, fetchFixtures);
    expect(newest?.roomCode).toBe("aa1111");
    expect(sortSupabaseDevRooms([
      { createdAt: 42, roomCode: "z" },
      { createdAt: 42, roomCode: "a" },
      { createdAt: 10, roomCode: "b" },
    ]).map(x => x.roomCode)).toEqual(["a","z","b"]);
  });

  it("reads by exact normalized code, never fuzzy matching", async () => {
    const actual = await getSupabaseDevRoomByCode(config, " cc3333 ", fetchFixtures);
    expect(actual?._id).toBe("id_c");
    expect(await getSupabaseDevRoomByCode(config, "CC3333", fetchFixtures)).toBeNull();
    expect(await getSupabaseDevRoomByCode(config, "", fetchFixtures)).toBeNull();
  });

  it("fails closed if two rows unexpectedly share one room code", async () => {
    const duplicate = vi.fn(async () => ({
      ok: true, status: 200, json: async () => [
        fixtures[0], { ...fixtures[0], convex_id: "id_duplicate" },
      ],
    })) as unknown as typeof fetch;
    await expect(getSupabaseDevRoomByCode(config, "zz9999", duplicate))
      .rejects.toThrow("duplicate room code");
  });

  it("rejects all DEV room calls when the environment is production", async () => {
    const production = { ...config, VITE_PLP_RUNTIME_ENVIRONMENT: "production" };
    const fetcher = vi.fn() as unknown as typeof fetch;
    await expect(getLatestActiveSupabaseDevRoom(production, fetcher))
      .rejects.toThrow(/staging opt-in/);
    expect(vi.mocked(fetcher)).not.toHaveBeenCalled();
  });
});
