import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { Readable } from "node:stream";
import { buildProfileUpdateApprovalPatch } from "../convex/lib/profileUpdateReview.ts";
import {
  handleHubLink,
  handleHubProfile,
  nodeHandler,
  type ProfileStore,
} from "./plp-hub-endpoints.ts";
import type { UpdateRequest } from "./plp-hub-integration.ts";

const secret = "fixture-secret-that-is-at-least-32-chars";
const now = 1_800_000_000_000;
const body = {
  member_id: "profile-a",
  nickname: "GalonPro",
  game_id: "55667788",
  server_id: "2233",
  whatsapp: "081234567890",
  roles: ["Jungle", "EXP"],
  heroes: ["Ling"],
  updated_at: new Date(now - 1000).toISOString(),
};

function signed(raw: string, time = String(now), sig?: string) {
  return new Request("https://example.test/api/hub/profile", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-plp-time": time,
      "x-plp-signature":
        sig ?? createHmac("sha256", secret).update(`profil:${time}:${raw}`).digest("hex"),
    },
    body: raw,
  });
}

function memoryStore(
  profiles: Record<string, Record<string, unknown>>,
  takenIds: string[] = [],
  requests: UpdateRequest[] = [],
) {
  const saved: Record<string, unknown>[] = [];
  const store: ProfileStore = {
    transaction: (fn) =>
      fn({
        load: async (id) => (profiles[id] ? structuredClone(profiles[id]) : null),
        mlbbIdTakenByOther: async (_id, gameId) => takenIds.includes(gameId),
        nicknameTakenByOther: async (id, nickname) =>
          Object.entries(profiles).some(
            ([k, p]) => k !== id && p.ingameNickname === nickname.toLowerCase(),
          ),
        openUpdateRequest: async (id) =>
          structuredClone(
            requests.find((r) => r.profileId === id && r.status === "pending") ?? null,
          ),
        saveUpdateRequest: async (request) => {
          const at = requests.findIndex((r) => r._id === request._id && request._id);
          if (at < 0) requests.push({ ...request, _id: `req-${requests.length + 1}` });
          else requests[at] = request;
        },
        save: async (id, payload) => {
          profiles[id] = payload;
          saved.push(payload);
        },
      }),
  };
  return { store, saved, requests };
}

const profile = () => ({
  _id: "profile-a",
  mobileLegendId: "11112222",
  mainRole: "Mid",
  secondaryRole: "Roam",
  updatedAt: 0,
});

describe("POST /api/hub/profile", () => {
  const run = (req: Request, store: ProfileStore, s: string | undefined = secret) =>
    handleHubProfile(req, { secret: s, store, now: () => now });

  it("503 without a configured secret, 405 for other methods", async () => {
    const { store } = memoryStore({});
    expect((await run(signed("{}"), store, "")).status).toBe(503);
    expect((await run(new Request("https://x.test", { method: "GET" }), store)).status).toBe(405);
  });

  it("401 for a bad signature or a stale clock before reading the store", async () => {
    const load = vi.fn();
    const store: ProfileStore = {
      transaction: async (fn) =>
        fn({
          load,
          mlbbIdTakenByOther: vi.fn(),
          nicknameTakenByOther: vi.fn(),
          save: vi.fn(),
          openUpdateRequest: vi.fn(),
          saveUpdateRequest: vi.fn(),
        }),
    };
    const raw = JSON.stringify(body);
    expect((await run(signed(raw, String(now), "0".repeat(64)), store)).status).toBe(401);
    expect((await run(signed(raw, String(now - 6 * 60_000)), store)).status).toBe(401);
    expect(load).not.toHaveBeenCalled();
  });

  it("400 for signed but malformed bodies, 413 for oversized bodies", async () => {
    const { store } = memoryStore({ "profile-a": profile() });
    expect((await run(signed("not json"), store)).status).toBe(400);
    expect((await run(signed(JSON.stringify({ ...body, roles: ["Carry"] })), store)).status).toBe(
      400,
    );
    expect(
      (await run(signed(JSON.stringify({ ...body, heroes: ["x".repeat(9000)] })), store)).status,
    ).toBe(413);
  });

  it("404 for a member_id that is not an eligible TeamSplitter profile", async () => {
    const { store } = memoryStore({});
    expect((await run(signed(JSON.stringify(body)), store)).status).toBe(404);
  });

  it("409 when the MLBB ID belongs to another profile", async () => {
    const { store, saved } = memoryStore({ "profile-a": profile() }, ["55667788"]);
    expect((await run(signed(JSON.stringify(body)), store)).status).toBe(409);
    expect(saved).toEqual([]);
  });

  it("200 saved once, then 200 outdated for the same retry and for an older batch", async () => {
    const profiles = { "profile-a": profile() };
    const { store, saved } = memoryStore(profiles);
    const first = await run(signed(JSON.stringify(body)), store);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({
      status: "saved",
      rolesApplied: true,
      identity: "pending",
    });
    const retry = await run(signed(JSON.stringify(body), String(now + 1)), store);
    expect(await retry.json()).toEqual({ status: "outdated" });
    const older = {
      ...body,
      updated_at: new Date(now - 60_000).toISOString(),
      roles: ["Roam", "Mid"],
    };
    expect(await (await run(signed(JSON.stringify(older)), store)).json()).toEqual({
      status: "outdated",
    });
    expect(saved).toHaveLength(1);
    expect(profiles["profile-a"]).toMatchObject({
      mainRole: "Jungle",
      secondaryRole: "EXP",
      mobileLegendId: "11112222",
    });
    expect(JSON.stringify(profiles)).not.toContain("081234567890");
  });

  it("skips the ownership check when the MLBB ID is already this profile's own", async () => {
    const { store } = memoryStore({ "profile-a": { ...profile(), mobileLegendId: "55667788" } }, [
      "55667788",
    ]);
    expect((await run(signed(JSON.stringify(body)), store)).status).toBe(200);
  });
});

describe("POST /api/hub/profile: identity goes to the admin review queue", () => {
  const run = async (store: ProfileStore, over: Record<string, unknown> = {}, at = now) => {
    const raw = JSON.stringify({ ...body, updated_at: new Date(at - 1000).toISOString(), ...over });
    const res = await handleHubProfile(signed(raw, String(at)), { secret, store, now: () => at });
    expect(res.status).toBe(200);
    return (await res.json()).identity;
  };
  const own = () => ({
    ...profile(),
    ingameNickname: "galonlama",
    ingameNicknameDisplay: "GalonLama",
    mlbbId: "11112222",
    mlbbServer: "1000",
    mlbbServerId: "1000",
  });

  it("queues nickname, ID and server without touching the profile", async () => {
    const profiles = { "profile-a": own() };
    const { store, requests } = memoryStore(profiles);
    expect(await run(store)).toBe("pending");
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      profileId: "profile-a",
      status: "pending",
      currentSnapshot: { ingameNicknameDisplay: "GalonLama", mlbbId: "11112222" },
      proposedChanges: {
        ingameNickname: "galonpro",
        ingameNicknameDisplay: "GalonPro",
        mobileLegendId: "55667788",
        mlbbId: "55667788",
        mlbbServer: "2233",
        mlbbServerId: "2233",
      },
    });
    expect(profiles["profile-a"]).toMatchObject({
      ingameNickname: "galonlama",
      mlbbId: "11112222",
    });
    expect(JSON.stringify(requests)).not.toContain("0812");
  });

  it("produces fields the existing approval accepts", async () => {
    const { store, requests } = memoryStore({ "profile-a": own() });
    await run(store);
    const patch = buildProfileUpdateApprovalPatch({
      request: requests[0] as never,
      now,
    });
    expect(patch).toMatchObject({
      mlbbId: "55667788",
      mlbbServerId: "2233",
      ingameNickname: "galonpro",
    });
  });

  it("does not ask again for the same identity after a rejection, but does for a new one", async () => {
    const { store, requests } = memoryStore({ "profile-a": own() });
    await run(store);
    requests[0].status = "rejected";
    expect(await run(store, { roles: ["Mid", "Roam"] }, now + 10_000)).toBe("none");
    expect(requests).toHaveLength(1);
    expect(await run(store, { game_id: "99887766" }, now + 20_000)).toBe("pending");
    expect(requests[1].proposedChanges).toMatchObject({ mlbbId: "99887766" });
  });

  it("merges into the member's open request and keeps its other fields", async () => {
    const open: UpdateRequest = {
      _id: "req-1",
      profileId: "profile-a",
      status: "pending",
      currentSnapshot: { displayName: "Lama" },
      proposedChanges: { displayName: "Baru" },
      changedFields: ["displayName"],
      createdAt: 5,
    };
    const { store, requests } = memoryStore({ "profile-a": own() }, [], [open]);
    expect(await run(store)).toBe("pending");
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      createdAt: 5,
      currentSnapshot: { displayName: "Lama" },
      proposedChanges: { displayName: "Baru", mlbbId: "55667788" },
    });
    const back = { nickname: "GalonLama", game_id: "11112222", server_id: "1000" };
    expect(await run(store, back, now + 10_000)).toBe("withdrawn");
    expect(requests[0]).toMatchObject({ status: "pending", changedFields: ["displayName"] });
  });

  it("closes its own request when Hub goes back to the current values", async () => {
    const { store, requests } = memoryStore({ "profile-a": own() });
    await run(store);
    const back = { nickname: "GalonLama", game_id: "11112222", server_id: "1000" };
    expect(await run(store, back, now + 10_000)).toBe("withdrawn");
    expect(requests[0]).toMatchObject({
      status: "rejected",
      reviewedBy: "PLP HUB",
      changedFields: [],
    });
  });

  it("none for equal values, a legacy combined ID, a newer local edit and a roles-only save", async () => {
    const same = { nickname: "GalonLama", game_id: "11112222", server_id: "1000" };
    const legacy = {
      ...profile(),
      ingameNickname: "GalonLama",
      mobileLegendId: "11112222 (1000)",
    };
    for (const [row, over] of [
      [own(), same],
      [legacy, same],
      [{ ...own(), updatedAt: now }, {}],
      [own(), { operation: "roles" }],
    ] as const) {
      const { store, requests } = memoryStore({ "profile-a": row });
      expect(await run(store, over)).toBe("none");
      expect(requests).toEqual([]);
    }
  });

  it("leaves out a nickname another profile uses and a server TeamSplitter would refuse", async () => {
    const other = { ...profile(), ingameNickname: "galonpro" };
    const a = memoryStore({ "profile-a": own(), "profile-b": other });
    expect(await run(a.store)).toBe("pending");
    expect(a.requests[0].proposedChanges).not.toHaveProperty("ingameNickname");
    const b = memoryStore({ "profile-a": own() });
    expect(await run(b.store, { server_id: "12345678" })).toBe("pending");
    expect(b.requests[0].changedFields).toEqual(["ingameNickname", "ingameNicknameDisplay"]);
  });
});

describe("POST /api/hub/link", () => {
  const deps = (over: Partial<Parameters<typeof handleHubLink>[1]> = {}) => ({
    secret,
    now: () => now,
    nonce: () => "nonce-fixture-1",
    verify: async (auth: string | null) => (auth === "Bearer good" ? "user_1" : null),
    findEligibleProfileId: async (clerkUserId: string) =>
      clerkUserId === "user_1" ? "profile-a" : null,
    ...over,
  });
  const req = (auth?: string) =>
    new Request("https://x.test/api/hub/link", {
      method: "POST",
      headers: auth ? { authorization: auth } : {},
    });

  it("401 without a valid session, 404 without an eligible profile", async () => {
    expect((await handleHubLink(req(), deps())).status).toBe(401);
    expect((await handleHubLink(req("Bearer bad"), deps())).status).toBe(401);
    expect(
      (await handleHubLink(req("Bearer good"), deps({ findEligibleProfileId: async () => null })))
        .status,
    ).toBe(404);
  });

  it("returns a no-store signed link for the caller's own member_id only", async () => {
    const res = await handleHubLink(req("Bearer good"), deps());
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const { url } = await res.json();
    const isi = new URL(url).searchParams.get("hubungkan")!.split(".")[0];
    expect(JSON.parse(Buffer.from(isi, "base64url").toString())).toEqual({
      mid: "profile-a",
      exp: now + 600_000,
      n: "nonce-fixture-1",
    });
  });

  it("503 when the shared secret is missing", async () => {
    expect((await handleHubLink(req("Bearer good"), deps({ secret: undefined }))).status).toBe(503);
  });
});

describe("nodeHandler", () => {
  it("passes the exact raw bytes through, so whitespace-sensitive signatures still verify", async () => {
    const raw = '{ "member_id" : "m-1",\n "nickname":"Pak é" }';
    const req = Object.assign(
      Readable.from([Buffer.from(raw.slice(0, 7)), Buffer.from(raw.slice(7))]),
      {
        method: "POST",
        url: "/api/hub/profile",
        headers: { "x-plp-time": "1" },
      },
    );
    const sent: { status?: number; body?: string; headers: Record<string, string> } = {
      headers: {},
    };
    const res = {
      set statusCode(v: number) {
        sent.status = v;
      },
      setHeader: (k: string, v: string) => {
        sent.headers[k] = v;
      },
      end: (b: Buffer) => {
        sent.body = b.toString();
      },
    };
    await nodeHandler(
      async (r) =>
        new Response(`${r.headers.get("x-plp-time")}|${await r.text()}`, { status: 201 }),
    )(req as never, res as never);
    expect(sent).toMatchObject({ status: 201, body: `1|${raw}` });
  });
});

describe("private owner profile operations", () => {
  const read = JSON.stringify({ operation: "read", member_id: "profile-a" });
  const run = (request: Request, store: ProfileStore) =>
    handleHubProfile(request, { store, secret, now: () => now });
  it("authenticates the signed member before returning only owner fields", async () => {
    const { store, saved } = memoryStore({
      "profile-a": {
        ...profile(),
        whatsappName: "081234567890",
        mlbbServer: "12",
        ingameNickname: "Galon",
        mainRole: "Gold",
        secret: "hidden",
      },
    });
    expect((await run(signed(read, String(now), "0".repeat(64)), store)).status).toBe(401);
    expect((await run(signed(read.replace("profile-a", "other")), store)).status).toBe(404);
    const r = await run(signed(read), store);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({
      member_id: "profile-a",
      nickname: "Galon",
      game_id: "11112222",
      server_id: "12",
      wa: "6281234567890",
      role: "Gold Lane",
      cad: "Roam",
      heroes: [],
    });
    expect(saved).toEqual([]);
  });
  it("allows role-only updates without inventing missing IDs or replacing protected fields", async () => {
    const original = {
      ...profile(),
      whatsappName: "private",
      hubProfile: { heroes: ["Ling"], updatedAt: 1 },
    };
    const { store, saved } = memoryStore({ "profile-a": original });
    const raw = JSON.stringify({
      ...body,
      operation: "roles",
      game_id: "",
      server_id: "",
      nickname: "",
      heroes: [],
    });
    expect((await run(signed(raw), store)).status).toBe(200);
    expect(saved[0]).toMatchObject({
      whatsappName: "private",
      mainRole: "Jungle",
      secondaryRole: "EXP",
      mobileLegendId: "11112222",
      hubProfile: { heroes: ["Ling"], roles: ["Jungle", "EXP"] },
    });
    expect((await run(signed(raw), store)).status).toBe(200);
    expect(saved.length).toBe(1);
  });
});
