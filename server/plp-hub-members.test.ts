import { afterEach, describe, expect, it, vi } from "vitest";
import { isMythicRank, PROFILE_RANKS } from "../convex/profileValidation.ts";
import { HUB_RANKS, hubRank } from "./plp-hub-rank.ts";

const { query, wrap, connect } = vi.hoisted(() => ({
  query: vi.fn(),
  connect: vi.fn(),
  wrap: vi.fn(),
}));
vi.mock("postgres", () => ({ default: connect }));
vi.mock("./runtime_adapter.ts", () => ({ createRuntimeNodeAdapter: wrap }));

const testToken = "test-only-token-for-hub-member-feed";
const testUrl = "https://example.test/api/hub/members";

async function handler() {
  vi.resetModules();
  wrap.mockImplementation(({ runtime }) => runtime);
  connect.mockReturnValue(query);
  vi.stubEnv("PLP_HUB_PLAYERS_TOKEN", testToken);
  vi.stubEnv("RUNTIME_DATABASE_URL", "postgres://fixture:fixture@fixture-pooler.test/db");
  return (await import("../api/plp-hub-members.ts")).default as unknown as (
    request: Request,
  ) => Promise<Response>;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("verified PLP Hub player feed", () => {
  it("rejects missing and wrong credentials before opening a connection", async () => {
    const run = await handler();
    expect((await run(new Request(testUrl))).status).toBe(401);
    expect(
      (await run(new Request(testUrl, { headers: { Authorization: "Bearer wrong" } }))).status,
    ).toBe(401);
    expect(connect).not.toHaveBeenCalled();
  });

  it("limits each response, returns a continuation and queries verified active profiles only", async () => {
    const run = await handler();
    query
      .mockResolvedValueOnce([
        { member_id: "profile-a", nickname: "A" },
        { member_id: "profile-b", nickname: "B" },
      ])
      .mockResolvedValueOnce([{ member_id: "profile-b", nickname: "B" }]);
    const headers = { Authorization: `Bearer ${testToken}` };
    const first = await run(new Request(`${testUrl}?limit=1`, { headers }));
    expect(first.headers.get("Cache-Control")).toBe("no-store");
    expect(await first.json()).toEqual({
      data: [{ member_id: "profile-a", nickname: "A", eligible: true }],
      next_cursor: "profile-a",
    });
    expect(query.mock.calls[0][0].join(" ")).toMatch(
      /verified_member[\s\S]+blocked[\s\S]+membershipDeactivatedAt/,
    );
    const next = await run(new Request(`${testUrl}?limit=1&cursor=profile-a`, { headers }));
    expect(query.mock.calls[1].slice(1)).toEqual(["profile-a", false, 2]);
    expect(await next.json()).toEqual({
      data: [{ member_id: "profile-b", nickname: "B", eligible: true }],
      next_cursor: null,
    });
  });

  it("returns a complete empty snapshot and rejects invalid pagination", async () => {
    const run = await handler();
    const headers = { Authorization: `Bearer ${testToken}` };
    expect((await run(new Request(`${testUrl}?limit=201`, { headers }))).status).toBe(400);
    expect(query).not.toHaveBeenCalled();
    query.mockResolvedValueOnce([]);
    expect(await (await run(new Request(testUrl, { headers }))).json()).toEqual({
      data: [],
      next_cursor: null,
    });
  });

  it("adds email_hash only for verified Google accounts and never exposes the Clerk id", async () => {
    const run = await handler();
    vi.stubEnv("PLP_SHARED_SECRET", "fixture-secret-that-is-at-least-32-chars");
    vi.stubEnv("CLERK_SECRET_KEY", "sk_test_fixture");
    const clerk = vi.fn(async () =>
      Response.json([
        {
          id: "user_a",
          external_accounts: [
            {
              provider: "oauth_google",
              email_address: " A@Contoh.id ",
              verification: { status: "verified" },
            },
          ],
          email_addresses: [
            { id: "e1", email_address: " A@Contoh.id ", verification: { status: "verified" } },
          ],
        },
        {
          id: "user_b",
          primary_email_address_id: "e2",
          external_accounts: [
            {
              provider: "oauth_google",
              email_address: "b@contoh.id",
              verification: { status: "unverified" },
            },
          ],
          email_addresses: [
            { id: "e2", email_address: "b@contoh.id", verification: { status: "verified" } },
          ],
        },
      ]),
    );
    vi.stubGlobal("fetch", clerk);
    query.mockResolvedValueOnce([
      { member_id: "profile-a", nickname: "A", clerk_user_id: "user_a" },
      { member_id: "profile-b", nickname: "B", clerk_user_id: "user_b" },
      { member_id: "profile-c", nickname: "C", clerk_user_id: "" },
    ]);
    const body = await (
      await run(new Request(testUrl, { headers: { Authorization: `Bearer ${testToken}` } }))
    ).json();
    const { createHmac } = await import("node:crypto");
    const expected = createHmac("sha256", "fixture-secret-that-is-at-least-32-chars")
      .update("email:a@contoh.id")
      .digest("hex");
    expect(body.data).toEqual([
      { member_id: "profile-a", nickname: "A", eligible: true, email_hash: expected },
      { member_id: "profile-b", nickname: "B", eligible: true },
      { member_id: "profile-c", nickname: "C", eligible: true },
    ]);
    const [url, init] = clerk.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.clerk.com/v1/users?limit=500&user_id=user_a&user_id=user_b");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer sk_test_fixture");
    vi.unstubAllGlobals();
  });

  it("still serves the feed without hashes when Clerk is unavailable", async () => {
    const run = await handler();
    vi.stubEnv("PLP_SHARED_SECRET", "fixture-secret-that-is-at-least-32-chars");
    vi.stubEnv("CLERK_SECRET_KEY", "sk_test_fixture");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("down", { status: 503 })),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    query.mockResolvedValueOnce([
      { member_id: "profile-a", nickname: "A", clerk_user_id: "user_a" },
    ]);
    const body = await (
      await run(new Request(testUrl, { headers: { Authorization: `Bearer ${testToken}` } }))
    ).json();
    expect(body.data).toEqual([{ member_id: "profile-a", nickname: "A", eligible: true }]);
    vi.unstubAllGlobals();
  });
});

it("includes pending profiles only for Google sync and fails closed without Clerk", async () => {
  const run = await handler();
  const headers = { Authorization: `Bearer ${testToken}` };
  const request = new Request(testUrl + "?identity=google", { headers });
  vi.stubEnv("PLP_SHARED_SECRET", "a".repeat(32));
  vi.stubEnv("CLERK_SECRET_KEY", "");
  expect((await run(request)).status).toBe(503);
  vi.stubEnv("CLERK_SECRET_KEY", "fixture");
  query.mockResolvedValueOnce([
    {
      member_id: "m",
      nickname: "Pending",
      eligible: false,
      game_id: "12345",
      server_id: "1",
      email: "private",
    },
  ]);
  expect(await (await run(request)).json()).toEqual({
    identity: "verified_google",
    data: [
      { member_id: "m", nickname: "Pending", eligible: false, game_id: "12345", server_id: "1" },
    ],
    next_cursor: null,
  });
});

it("matches the profile resolver for legacy and canonical IDs without exposing aliases", async () => {
  const run = await handler();
  const headers = { Authorization: `Bearer ${testToken}` };
  vi.stubEnv("PLP_SHARED_SECRET", "k".repeat(32));
  vi.stubEnv("CLERK_SECRET_KEY", "fixture");
  const legacy = {
    member_id: "a",
    nickname: "A",
    eligible: true,
    mobileLegendId: "12345678",
    mlbbServer: "123",
  };
  query.mockResolvedValueOnce([
    legacy,
    { ...legacy, member_id: "b", game_id: "87654321", server_id: "456" },
    { ...legacy, member_id: "c", mobileLegendId: "12345678 (321)", mlbbServer: null },
    { ...legacy, member_id: "d", mlbbServer: "Indonesia" },
  ]);
  const response = await run(new Request(testUrl + "?identity=google", { headers }));
  expect((await response.json()).data).toEqual([
    { member_id: "a", nickname: "A", eligible: true, game_id: "12345678", server_id: "123" },
    { member_id: "b", nickname: "A", eligible: true, game_id: "87654321", server_id: "456" },
    { member_id: "c", nickname: "A", eligible: true, game_id: "12345678", server_id: "321" },
    { member_id: "d", nickname: "A", eligible: true, game_id: "12345678" },
  ]);
  const sql = query.mock.calls[0][0].join(" ");
  expect(sql).toContain("mobileLegendId");
  expect(sql).toContain("mlbbServer'");
});

it("sends the latest rank to Hub, with stars only from Mythic up", async () => {
  expect(HUB_RANKS).toEqual([...PROFILE_RANKS]);
  for (const rank of PROFILE_RANKS)
    expect(hubRank(rank, "7")).toEqual(isMythicRank(rank) ? { rank, rank_stars: 7 } : { rank });
  const run = await handler();
  const headers = { Authorization: `Bearer ${testToken}` };
  vi.stubEnv("PLP_SHARED_SECRET", "k".repeat(32));
  vi.stubEnv("CLERK_SECRET_KEY", "fixture");
  const row = (member_id: string, rank: string | null, rank_stars: string | null) => ({
    member_id,
    nickname: "A",
    eligible: true,
    rank,
    rank_stars,
  });
  const rows = [row("a", "Mythical Glory", "72"), row("b", "Epic", "3"), row("c", "Palsu", null)];
  query.mockResolvedValueOnce([...rows, row("d", null, null)]).mockResolvedValueOnce(rows);
  const google = await (await run(new Request(testUrl + "?identity=google", { headers }))).json();
  expect(google.data).toEqual([
    { member_id: "a", nickname: "A", eligible: true, rank: "Mythical Glory", rank_stars: 72 },
    { member_id: "b", nickname: "A", eligible: true, rank: "Epic" },
    { member_id: "c", nickname: "A", eligible: true },
    { member_id: "d", nickname: "A", eligible: true },
  ]);
  expect(query.mock.calls[0][0].join(" ")).toContain("payload->>'currentRank' AS rank");
  const old = await (await run(new Request(testUrl, { headers }))).json();
  expect(JSON.stringify(old.data)).not.toContain("rank");
});
