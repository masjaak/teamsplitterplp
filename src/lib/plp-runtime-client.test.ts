import { describe, expect, it, vi } from "vitest";
import { anyApi } from "convex/server";
import { ConvexError } from "convex/values";
import { PlpRuntimeClient, resolveRuntimeEndpoint } from "./plp-runtime-client";

function server(
  handler: (body: { kind: string; path: string; args: unknown }, auth: string | null) => unknown,
) {
  return vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    const auth = (init.headers as Record<string, string>).Authorization ?? null;
    return new Response(JSON.stringify(handler(body, auth)));
  }) as unknown as typeof fetch;
}
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("PlpRuntimeClient (ConvexReactClient-compatible)", () => {
  it("resolves the serverless runtime override against the page origin", () => {
    expect(resolveRuntimeEndpoint("/api/plp-runtime", "https://pakloginpak.web.id"))
      .toBe("https://pakloginpak.web.id/api/plp-runtime");
    expect(resolveRuntimeEndpoint("https://suvtgnqkjbafvaqcnpes.supabase.co/functions/v1/plp-runtime"))
      .toBe("https://suvtgnqkjbafvaqcnpes.supabase.co/functions/v1/plp-runtime");
  });
  it("opens a quota circuit on HTTP 402 and recovers only after an explicit retry", async () => {
    vi.useFakeTimers();
    try {
      let restricted = true;
      const fetcher = vi.fn(async () => restricted
        ? new Response("", { status: 402 })
        : new Response(JSON.stringify({ status: "success", value: 7 }))
      ) as unknown as typeof fetch;
      const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher });
      await expect(client.query(anyApi.a.mine)).rejects.toThrow(/temporarily unavailable/i);
      await expect(client.query(anyApi.a.mine)).rejects.toThrow(/temporarily unavailable/i);
      await expect(client.mutation(anyApi.a.write)).rejects.toThrow(/temporarily unavailable/i);
      expect(fetcher).toHaveBeenCalledTimes(1);
      restricted = false;
      await vi.advanceTimersByTimeAsync(60_000);
      await expect(client.query(anyApi.a.mine)).rejects.toThrow(/temporarily unavailable/i);
      expect(fetcher).toHaveBeenCalledTimes(1);
      await client.retryConnection();
      expect(client.runtimeStatus()).toBe("healthy");
      expect(fetcher).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
  it("drops cached private watch results immediately on logout", async () => {
    const fetcher = server((_body, auth) => auth
      ? { status: "success", value: { privateName: "Member A" } }
      : { status: "error", errorData: "Unauthorized" });
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher });
    client.setAuth(async () => "member-a-token");
    await flush();
    const watch = client.watchQuery(anyApi.a.mine);
    watch.onUpdate(() => {});
    await flush();
    expect(watch.localQueryResult()).toEqual({ privateName: "Member A" });
    client.clearAuth();
    expect(watch.localQueryResult()).toBeUndefined();
  });
  it("delivers watched query results to listeners and localQueryResult", async () => {
    const fetcher = server(() => ({ status: "success", value: [1, 2] }));
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher });
    const watch = client.watchQuery(anyApi.rooms.listRooms as never, {});
    const listener = vi.fn();
    const stop = watch.onUpdate(listener);
    expect(watch.localQueryResult()).toBeUndefined();
    await flush();
    expect(listener).toHaveBeenCalled();
    expect(watch.localQueryResult()).toEqual([1, 2]);
    expect(JSON.parse((fetcher as any).mock.calls[0][1].body)).toEqual({
      kind: "query",
      path: "rooms:listRooms",
      args: {},
    });
    stop();
  });

  it("rethrows ConvexError data from queries and mutations like Convex", async () => {
    const fetcher = server(() => ({
      status: "error",
      errorMessage: "x",
      errorData: { code: "ADMIN_SESSION_EXPIRED" },
    }));
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher });
    const watch = client.watchQuery(anyApi.a.b as never, {});
    watch.onUpdate(() => {});
    await flush();
    expect(() => watch.localQueryResult()).toThrow(ConvexError);
    const error = (await client.mutation(anyApi.a.c as never, {}).catch((e) => e)) as ConvexError<{
      code: string;
    }>;
    expect(error).toBeInstanceOf(ConvexError);
    expect(error.data).toEqual({ code: "ADMIN_SESSION_EXPIRED" });
  });

  it("sends the Clerk token from setAuth and reports auth state", async () => {
    const seen: Array<string | null> = [];
    const fetcher = server((_b, auth) => {
      seen.push(auth);
      return { status: "success", value: null };
    });
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher });
    const onChange = vi.fn();
    client.setAuth(async () => "jwt-token", onChange);
    await flush();
    expect(onChange).toHaveBeenCalledWith(true);
    await client.query(anyApi.a.b as never, {});
    expect(seen.at(-1)).toBe("Bearer jwt-token");
    client.clearAuth();
    await client.query(anyApi.a.b as never, {});
    expect(seen.at(-1)).toBeNull();
  });

  it("refetches active watches after a mutation and on invalidation", async () => {
    let n = 0;
    const fetcher = server((b) => ({ status: "success", value: b.kind === "query" ? ++n : "ok" }));
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher });
    const watch = client.watchQuery(anyApi.a.count as never, {});
    watch.onUpdate(() => {});
    await flush();
    expect(watch.localQueryResult()).toBe(1);
    await client.mutation(anyApi.a.bump as never, {});
    await flush();
    expect(watch.localQueryResult()).toBe(2);
    client.invalidate();
    await flush();
    expect(watch.localQueryResult()).toBe(3);
  });

  it("keeps the last good value when a refetch hits a transient server failure", async () => {
    // 2026-11-30: a 53300 blip threw into the route error boundary and wiped the squad form.
    let fail = false;
    const fetcher = server(() =>
      fail ? { status: "error", errorMessage: "Server Error [abc]" } : { status: "success", value: 7 },
    );
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher });
    const watch = client.watchQuery(anyApi.a.mine as never, {});
    watch.onUpdate(() => {});
    await flush();
    fail = true;
    client.invalidate();
    await flush();
    expect(watch.localQueryResult()).toBe(7);
  });

  it("still surfaces domain errors (ConvexError) after a good value", async () => {
    let fail = false;
    const fetcher = server(() =>
      fail
        ? { status: "error", errorMessage: "x", errorData: { code: "ADMIN_SESSION_EXPIRED" } }
        : { status: "success", value: 7 },
    );
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher });
    const watch = client.watchQuery(anyApi.a.mine as never, {});
    watch.onUpdate(() => {});
    await flush();
    fail = true;
    client.invalidate();
    await flush();
    expect(() => watch.localQueryResult()).toThrow(ConvexError);
  });

  it("refreshes only watches that read a changed table, coalescing bursts", async () => {
    // 2026-11-30: every write anywhere refetched every watched query on every open tab.
    const calls: string[] = [];
    const fetcher = server((b) => {
      calls.push(b.path);
      const tables = b.path === "a:rooms" ? ["rooms"] : ["profiles"];
      return { status: "success", value: calls.length, tables };
    });
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher, tableDelayMs: 0 });
    client.watchQuery(anyApi.a.rooms as never, {}).onUpdate(() => {});
    client.watchQuery(anyApi.a.profiles as never, {}).onUpdate(() => {});
    await flush();
    calls.length = 0;
    client.invalidateTable("rooms");
    client.invalidateTable("rooms");
    client.invalidateTable("_scheduled_functions");
    await flush();
    await flush();
    expect(calls).toEqual(["a:rooms"]);
  });

  it("refreshes a watch with no table information on any table change", async () => {
    const calls: string[] = [];
    const fetcher = server((b) => {
      calls.push(b.path);
      return { status: "success", value: 1 };
    });
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher, tableDelayMs: 0 });
    client.watchQuery(anyApi.a.legacy as never, {}).onUpdate(() => {});
    await flush();
    client.invalidateTable("anything");
    await flush();
    await flush();
    expect(calls).toEqual(["a:legacy", "a:legacy"]);
  });

  it("shares one request between identical watches and stops refetching unsubscribed ones", async () => {
    const fetcher = server(() => ({ status: "success", value: 1 }));
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher });
    const a = client.watchQuery(anyApi.a.b as never, { x: 1 }).onUpdate(() => {});
    const b = client.watchQuery(anyApi.a.b as never, { x: 1 }).onUpdate(() => {});
    await flush();
    expect((fetcher as any).mock.calls).toHaveLength(1);
    a();
    b();
    client.invalidate();
    await flush();
    expect((fetcher as any).mock.calls).toHaveLength(1);
  });

  it("retries transient Edge failures for queries only", async () => {
    let attempts = 0;
    const fetcher = vi.fn(async (_u: string, init: RequestInit) => {
      attempts++;
      const { kind } = JSON.parse(init.body as string);
      if (kind === "query" && attempts < 3) return new Response("", { status: 546 });
      if (kind === "mutation") return new Response("", { status: 546 });
      return new Response(JSON.stringify({ status: "success", value: "ok" }));
    }) as unknown as typeof fetch;
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher, retryDelayMs: 0 });
    await expect(client.query(anyApi.a.b as never, {})).resolves.toBe("ok");
    expect(attempts).toBe(3);
    attempts = 0;
    await expect(client.mutation(anyApi.a.c as never, {})).rejects.toThrow();
    expect(attempts).toBe(1);
  });
});

describe("auth arriving while a query is in flight", () => {
  it("re-runs the query with the token instead of keeping the unauthenticated result", async () => {
    const { PlpRuntimeClient } = await import("./plp-runtime-client");
    const { anyApi } = await import("convex/server");
    const pending: Array<() => void> = [];
    const fetcher = (async (_url: string, init: RequestInit) => {
      const authed = new Headers(init.headers).has("Authorization");
      await new Promise<void>((r) => pending.push(r));
      const body = authed ? { status: "success", value: { clerkUserId: "u1" } } : { status: "error", errorMessage: "Unauthorized" };
      return new Response(JSON.stringify(body), { status: 200 });
    }) as unknown as typeof fetch;
    const client = new PlpRuntimeClient("https://x.test/functions/v1/plp-runtime", "k", { fetcher });
    const watch = client.watchQuery(anyApi.profiles.getMyProfile, { clerkUserId: "u1" });
    watch.onUpdate(() => {});
    client.setAuth(async () => "token");
    for (let i = 0; i < 20 && pending.length; i++) { pending.shift()!(); await new Promise((r) => setTimeout(r, 0)); }
    await new Promise((r) => setTimeout(r, 0));
    while (pending.length) { pending.shift()!(); await new Promise((r) => setTimeout(r, 0)); }
    expect(watch.localQueryResult()).toEqual({ clerkUserId: "u1" });
  });
});

describe("write dependency egress guard", () => {
  it("refreshes only affected watches after a mutation with committed table metadata", async () => {
    const calls: string[] = [];
    const fetcher = server((b) => {
      calls.push(b.path);
      if (b.kind === "mutation") return { status: "success", value: true, writtenTables: ["rooms"] };
      return { status: "success", value: calls.length, tables: b.path === "a:rooms" ? ["rooms"] : ["profiles"] };
    });
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher });
    client.watchQuery(anyApi.a.rooms, {}).onUpdate(() => {});
    client.watchQuery(anyApi.a.profiles, {}).onUpdate(() => {});
    await flush();
    calls.length = 0;
    await client.mutation(anyApi.a.write, {});
    await flush();
    expect(calls).toEqual(["a:write", "a:rooms"]);
  });

  it("does not refetch on a confirmed no-op mutation; legacy metadata and actions still refresh", async () => {
    const calls: string[] = [];
    let writtenTables: string[] | undefined = [];
    const fetcher = server((b) => {
      calls.push(b.path);
      return b.kind === "query"
        ? { status: "success", value: 1, tables: ["rooms"] }
        : { status: "success", value: true, writtenTables };
    });
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher });
    client.watchQuery(anyApi.a.rooms, {}).onUpdate(() => {});
    await flush();
    calls.length = 0;
    await client.mutation(anyApi.a.write, {});
    await flush();
    expect(calls).toEqual(["a:write"]);
    writtenTables = undefined;
    await client.mutation(anyApi.a.write, {});
    await flush();
    expect(calls).toEqual(["a:write", "a:write", "a:rooms"]);
    writtenTables = [];
    await client.action(anyApi.a.act, {});
    await flush();
    expect(calls.at(-1)).toBe("a:rooms");
  });

  it("refreshes unknown and wildcard dependencies and respects auth invalidation", async () => {
    const calls: string[] = [];
    const fetcher = server((b) => {
      calls.push(b.path);
      if (b.kind === "mutation") return { status: "success", value: true, writtenTables: ["rooms"] };
      return { status: "success", value: 1, tables: b.path === "a:wild" ? ["*"] : b.path === "a:known" ? ["profiles"] : undefined };
    });
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher });
    for (const ref of [anyApi.a.unknown, anyApi.a.wild, anyApi.a.known]) client.watchQuery(ref, {}).onUpdate(() => {});
    await flush();
    calls.length = 0;
    await client.mutation(anyApi.a.write, {});
    await flush();
    expect(calls).toEqual(["a:write", "a:unknown", "a:wild"]);
    calls.length = 0;
    client.clearAuth();
    await flush();
    expect(calls).toEqual(["a:unknown", "a:wild", "a:known"]);
  });
});

describe("runtime connection status", () => {
  it("opens the 402 breaker without background requests and recovers only on an explicit retry", async () => {
    let blocked = true;
    const fetcher = vi.fn(async () => blocked
      ? new Response("quota", { status: 402 })
      : new Response(JSON.stringify({ status: "success", value: 7 }), { status: 200 }));
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher });
    const states: string[] = [];
    client.subscribeToRuntimeStatus((status) => states.push(status));
    const watch = client.watchQuery(anyApi.a.profile as never, {});
    watch.onUpdate(() => {});

    await flush();
    expect(client.runtimeStatus()).toBe("quota_blocked");
    const callsAtOpen = fetcher.mock.calls.length;
    client.invalidate();
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(callsAtOpen);

    blocked = false;
    await client.retryConnection();
    await flush();
    expect(client.runtimeStatus()).toBe("healthy");
    expect(fetcher).toHaveBeenCalledTimes(callsAtOpen + 1);
    expect(states).toContain("quota_blocked");
    expect(states.at(-1)).toBe("healthy");
  });

  it("keeps an unresolved query unresolved on 402 so auth guards do not treat it as absent", async () => {
    const client = new PlpRuntimeClient("https://rt.test", "pk", {
      fetcher: vi.fn(async () => new Response("quota", { status: 402 })) as unknown as typeof fetch,
    });
    const watch = client.watchQuery(anyApi.profiles.getMyProfile as never, { clerkUserId: "u1" });
    watch.onUpdate(() => {});
    await flush();

    expect(client.runtimeStatus()).toBe("quota_blocked");
    expect(watch.localQueryResult()).toBeUndefined();
  });

  it("reports ordinary transport failures as degraded and successful requests as healthy", async () => {
    let status = 503;
    const client = new PlpRuntimeClient("https://rt.test", "pk", {
      fetcher: vi.fn(async () => status === 503
        ? new Response("unavailable", { status })
        : new Response(JSON.stringify({ status: "success", value: 1 }), { status: 200 })) as unknown as typeof fetch,
      retryDelayMs: 0,
    });

    await expect(client.query(anyApi.a.profile as never, {})).rejects.toThrow();
    expect(client.runtimeStatus()).toBe("degraded");
    status = 200;
    await client.query(anyApi.a.profile as never, {});
    expect(client.runtimeStatus()).toBe("healthy");
  });

  it("opens the quota breaker if a transient query retry returns HTTP 402", async () => {
    let attempts = 0;
    const fetcher = vi.fn(async () => {
      attempts += 1;
      return new Response("unavailable", { status: attempts === 1 ? 503 : 402 });
    });
    const client = new PlpRuntimeClient("https://rt.test", "pk", {
      fetcher: fetcher as unknown as typeof fetch,
      retryDelayMs: 0,
    });

    await expect(client.query(anyApi.a.profile as never, {})).rejects.toThrow();

    expect(client.runtimeStatus()).toBe("quota_blocked");
    const callsAtOpen = fetcher.mock.calls.length;
    await expect(client.query(anyApi.a.profile as never, {})).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(callsAtOpen);
  });
});

// Regression 2026-12-23: a failed or hung first read was indistinguishable from "still loading",
// so sign-up and login sat on the loading screen until a manual reload or the 30s poll.
describe("self-healing reads", () => {
  const ok = (value: unknown, extra = {}) =>
    new Response(JSON.stringify({ status: "success", value, ...extra }));
  const make = (fetcher: unknown, options = {}) =>
    new PlpRuntimeClient("https://rt.test", "pk", {
      fetcher: fetcher as typeof fetch,
      retryDelayMs: 1,
      ...options,
    });

  it("retries a first read that failed until it succeeds, without a poll", async () => {
    let calls = 0;
    const client = make(async () =>
      ++calls < 4 ? new Response("{}", { status: 500 }) : ok("profil"),
    );
    const watch = client.watchQuery(anyApi.a.mine as never, {});
    watch.onUpdate(() => {});
    await vi.waitFor(() => expect(watch.localQueryResult()).toBe("profil"));
    expect(client.runtimeStatus()).toBe("healthy");
  });

  it("stops retrying once nobody watches the query", async () => {
    const fetcher = vi.fn(async () => new Response("{}", { status: 500 }));
    const client = make(fetcher);
    const stop = client.watchQuery(anyApi.a.mine as never, {}).onUpdate(() => {});
    await vi.waitFor(() => expect(fetcher.mock.calls.length).toBeGreaterThan(1));
    stop();
    await new Promise((r) => setTimeout(r, 5));
    const settled = fetcher.mock.calls.length;
    await new Promise((r) => setTimeout(r, 40));
    expect(fetcher.mock.calls.length).toBe(settled);
  });

  it("aborts a request that never answers and recovers", async () => {
    let calls = 0;
    const client = make(
      (_url: string, init: RequestInit) =>
        ++calls === 1
          ? new Promise((_resolve, reject) =>
              init.signal!.addEventListener("abort", () => reject(new Error("aborted"))),
            )
          : Promise.resolve(ok(1)),
      { queryTimeoutMs: 10 },
    );
    const watch = client.watchQuery(anyApi.a.mine as never, {});
    watch.onUpdate(() => {});
    await vi.waitFor(() => expect(watch.localQueryResult()).toBe(1));
  });

  it("surfaces a rejected request (HTTP 400) instead of loading forever", async () => {
    const client = make(
      async () =>
        new Response(
          JSON.stringify({ status: "error", errorMessage: "ArgumentValidationError: x" }),
          { status: 400 },
        ),
    );
    const watch = client.watchQuery(anyApi.a.mine as never, {});
    watch.onUpdate(() => {});
    await flush();
    expect(() => watch.localQueryResult()).toThrow(/ArgumentValidationError/);
  });

  it("stays degraded while one watched read keeps failing, even if others succeed", async () => {
    const client = make(async (_url: string, init: RequestInit) =>
      JSON.parse(init.body as string).path === "a:bad"
        ? new Response("{}", { status: 500 })
        : ok(1),
    );
    const stop = client.watchQuery(anyApi.a.bad as never, {}).onUpdate(() => {});
    await flush();
    await client.query(anyApi.a.good as never, {});
    expect(client.runtimeStatus()).toBe("degraded");
    stop();
    await flush();
    expect(client.runtimeStatus()).toBe("healthy");
  });
});

describe("reads across a route change", () => {
  it("keeps the value when a page unmounts and the next one reads the same query", async () => {
    const fetcher = server(() => ({ status: "success", value: 7 }));
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher });
    const watch = client.watchQuery(anyApi.a.mine as never, {});
    const stop = watch.onUpdate(() => {});
    await flush();
    stop();
    watch.onUpdate(() => {});
    expect(watch.localQueryResult()).toBe(7);
    await flush();
    expect(watch.localQueryResult()).toBe(7);
    expect((fetcher as any).mock.calls).toHaveLength(1);
  });

  it("does not hand a cached error to the next reader", async () => {
    let fail = true;
    const fetcher = server(() =>
      fail ? { status: "error", errorData: "Unauthorized" } : { status: "success", value: 7 },
    );
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher });
    const watch = client.watchQuery(anyApi.a.mine as never, {});
    const stop = watch.onUpdate(() => {});
    await flush();
    expect(() => watch.localQueryResult()).toThrow();
    fail = false;
    stop();
    watch.onUpdate(() => {});
    expect(watch.localQueryResult()).toBeUndefined();
    await flush();
    expect(watch.localQueryResult()).toBe(7);
  });
});

describe("mutations and the reads they change", () => {
  it("resolves only after affected queries show the write, like Convex", async () => {
    let profile: string | null = null;
    const fetcher = server((b) => {
      if (b.kind === "mutation") {
        profile = "pending_review";
        return { status: "success", value: true, writtenTables: ["profiles"] };
      }
      return { status: "success", value: profile, tables: ["profiles"] };
    });
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher });
    const watch = client.watchQuery(anyApi.a.profile as never, {});
    watch.onUpdate(() => {});
    await flush();
    expect(watch.localQueryResult()).toBeNull();
    await client.mutation(anyApi.a.submit, {});
    expect(watch.localQueryResult()).toBe("pending_review");
  });

  it("keeps an in-flight read when a finished write touched unrelated tables", async () => {
    const calls: string[] = [];
    let release = () => {};
    const fetcher = (async (_url: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string);
      calls.push(body.path);
      if (body.kind === "query") await new Promise<void>((r) => (release = r));
      return new Response(
        JSON.stringify(
          body.kind === "query"
            ? { status: "success", value: 1, tables: ["profiles"] }
            : { status: "success", value: 1, writtenTables: ["signedUsers"] },
        ),
      );
    }) as unknown as typeof fetch;
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher });
    const watch = client.watchQuery(anyApi.a.profile as never, {});
    watch.onUpdate(() => {});
    const write = client.mutation(anyApi.a.seen, {});
    await flush();
    release();
    await write;
    await flush();
    expect(watch.localQueryResult()).toBe(1);
    expect(calls).toEqual(["a:profile", "a:seen"]);
  });
});

describe("Clerk token hand-off", () => {
  it("never sends a signed-in request without a token, and reports auth once it arrives", async () => {
    // ConvexProviderWithClerk turns a failed getToken() into null while the member is signed in.
    let tokens = 0;
    const seen: Array<string | null> = [];
    const fetcher = server((_b, auth) => {
      seen.push(auth);
      return { status: "success", value: 7 };
    });
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher, retryDelayMs: 1 });
    const onChange = vi.fn();
    client.setAuth(async () => (++tokens < 5 ? null : "jwt"), onChange);
    const watch = client.watchQuery(anyApi.a.mine as never, {});
    watch.onUpdate(() => {});
    await vi.waitFor(() => expect(watch.localQueryResult()).toBe(7));
    await vi.waitFor(() => expect(onChange).toHaveBeenLastCalledWith(true));
    expect(seen.every((auth) => auth === "Bearer jwt")).toBe(true);
  });

  it("refreshes a token the server rejected and repeats the request once", async () => {
    const forced: boolean[] = [];
    const fetcher = server((_b, auth) =>
      auth === "Bearer fresh"
        ? { status: "success", value: "ok" }
        : { status: "error", errorData: "Sesi login tidak valid.", authError: true },
    );
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher });
    client.setAuth(async ({ forceRefreshToken }) => {
      forced.push(forceRefreshToken);
      return forceRefreshToken ? "fresh" : "expired";
    });
    await expect(client.mutation(anyApi.a.submit as never, {})).resolves.toBe("ok");
    expect(forced.filter(Boolean)).toHaveLength(1);
  });

  it("surfaces the rejection when a fresh token is refused too", async () => {
    const fetcher = server(() => ({
      status: "error",
      errorData: "Sesi login tidak valid.",
      authError: true,
    }));
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher });
    client.setAuth(async () => "bad");
    await expect(client.query(anyApi.a.mine as never, {})).rejects.toThrow(ConvexError);
  });

  it("keeps the same result object when a refetch returns the same data", async () => {
    let rows = [{ id: 1, name: "A" }];
    const fetcher = server(() => ({ status: "success", value: rows, tables: ["rooms"] }));
    const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher });
    const watch = client.watchQuery(anyApi.a.list);
    const listener = vi.fn();
    watch.onUpdate(listener);
    await flush();
    const first = watch.localQueryResult();
    client.invalidate();
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(2);
    // A new object here re-renders every reader and re-seeds forms every 30 seconds.
    expect(watch.localQueryResult()).toBe(first);
    expect(listener).toHaveBeenCalledTimes(1);
    rows = [{ id: 1, name: "B" }];
    client.invalidate();
    await flush();
    expect(watch.localQueryResult()).toEqual(rows);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  // Reads for a returning member: held -> auth arrives | signed out | wait expires.
  describe("holding reads for a known session", () => {
    const setup = () => {
      const seen: (string | null)[] = [];
      const fetcher = server((_b, auth) => {
        seen.push(auth);
        return { status: "success", value: auth };
      });
      const client = new PlpRuntimeClient("https://rt.test", "pk", { fetcher });
      return { client, seen };
    };

    it("sends each read once, signed in, when auth arrives", async () => {
      const { client, seen } = setup();
      client.holdReadsForAuth(1_000);
      const watch = client.watchQuery(anyApi.a.mine);
      watch.onUpdate(() => {});
      client.invalidate();
      await flush();
      expect(seen).toEqual([]);
      client.setAuth(async () => "jwt");
      await flush();
      expect(seen).toEqual(["Bearer jwt"]);
      expect(watch.localQueryResult()).toBe("Bearer jwt");
    });

    it("reads as a guest when the wait expires or the session turns out to be signed out", async () => {
      const expired = setup();
      expired.client.holdReadsForAuth(5);
      expired.client.watchQuery(anyApi.a.mine).onUpdate(() => {});
      await new Promise((r) => setTimeout(r, 20));
      expect(expired.seen).toEqual([null]);

      const signedOut = setup();
      signedOut.client.holdReadsForAuth(1_000);
      signedOut.client.watchQuery(anyApi.a.mine).onUpdate(() => {});
      signedOut.client.stopHoldingReads();
      await flush();
      expect(signedOut.seen).toEqual([null]);
      // Nothing held any more, so repeating it must not refetch.
      signedOut.client.stopHoldingReads();
      await flush();
      expect(signedOut.seen).toEqual([null]);
    });

    it("never holds a write", async () => {
      const { client, seen } = setup();
      client.holdReadsForAuth(1_000);
      await client.mutation(anyApi.a.write);
      expect(seen).toHaveLength(1);
    });
  });
});
