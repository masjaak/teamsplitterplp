import { afterEach, describe, expect, it, vi } from "vitest";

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
  return (await import("../api/plp-hub-members.ts")).default as unknown as (request: Request) => Promise<Response>;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("verified PLP Hub player feed", () => {
  it("rejects missing and wrong credentials before opening a connection", async () => {
    const run = await handler();
    expect((await run(new Request(testUrl))).status).toBe(401);
    expect((await run(new Request(testUrl, { headers: { Authorization: "Bearer wrong" } }))).status).toBe(401);
    expect(connect).not.toHaveBeenCalled();
  });

  it("limits each response, returns a continuation and queries verified active profiles only", async () => {
    const run = await handler();
    query.mockResolvedValueOnce([
      { member_id: "profile-a", nickname: "A" },
      { member_id: "profile-b", nickname: "B" },
    ]).mockResolvedValueOnce([{ member_id: "profile-b", nickname: "B" }]);
    const headers = { Authorization: `Bearer ${testToken}` };
    const first = await run(new Request(`${testUrl}?limit=1`, { headers }));
    expect(first.headers.get("Cache-Control")).toBe("no-store");
    expect(await first.json()).toEqual({
      data: [{ member_id: "profile-a", nickname: "A", eligible: true }],
      next_cursor: "profile-a",
    });
    expect(query.mock.calls[0][0].join(" ")).toMatch(/verified_member[\s\S]+blocked[\s\S]+membershipDeactivatedAt/);
    const next = await run(new Request(`${testUrl}?limit=1&cursor=profile-a`, { headers }));
    expect(query.mock.calls[1].slice(1)).toEqual(["profile-a", 2]);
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
    expect(await (await run(new Request(testUrl, { headers }))).json()).toEqual({ data: [], next_cursor: null });
  });
});
