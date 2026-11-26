import { describe, expect, it } from "vitest";
import {
  anyApi,
  internalMutationGeneric,
  mutationGeneric,
  queryGeneric,
  actionGeneric,
} from "convex/server";
import { ConvexError, v } from "convex/values";
import { MemoryStore } from "../../supabase/runtime/database";
import { buildRegistry, invoke } from "../../supabase/runtime/invoke";

const modules = {
  rooms: {
    list: queryGeneric({
      args: { status: v.optional(v.string()) },
      handler: async (ctx, args) =>
        (await ctx.db.query("rooms").collect()).filter(
          (r) => !args.status || r.status === args.status,
        ),
    }),
    whoami: queryGeneric({
      args: {},
      handler: async (ctx) => (await ctx.auth.getUserIdentity())?.subject ?? null,
    }),
    sneakyWrite: queryGeneric({
      args: {},
      handler: async (ctx) => (ctx.db as any).insert("rooms", {}),
    }),
    create: mutationGeneric({
      args: { title: v.string(), max: v.number() },
      handler: async (ctx, args) => {
        if (args.max < 2) throw new ConvexError("Minimal 2 pemain.");
        const id = await ctx.db.insert("rooms", { title: args.title, status: "Open" });
        await ctx.runMutation(anyApi.rooms.audit as never, { roomId: id });
        return id;
      },
    }),
    audit: internalMutationGeneric({
      args: { roomId: v.id("rooms") },
      handler: async (ctx, args) => ctx.db.insert("auditLogs", { roomId: args.roomId }),
    }),
    later: mutationGeneric({
      args: {},
      handler: async (ctx) =>
        ctx.scheduler.runAfter(1000, anyApi.rooms.audit as never, {
          roomId: "jd75da1q7qzw5ard9f33nv0w598bgma4",
        }),
    }),
    ping: actionGeneric({
      args: {},
      handler: async (ctx) => ctx.runQuery(anyApi.rooms.list as never, {}),
    }),
  },
};

function setup(identity: unknown = null) {
  const store = new MemoryStore();
  store.load("rooms", {
    _id: "jd75da1q7qzw5ard9f33nv0w598bgma4",
    _creationTime: 1,
    title: "A",
    status: "Closed",
  });
  const deps = {
    store,
    indexes: {},
    identity,
    transaction: <T>(fn: (s: MemoryStore) => Promise<T>) => fn(store),
  };
  return { store, deps, registry: buildRegistry(modules) };
}

describe("runtime invocation", () => {
  it("runs a public query with validated args", async () => {
    const { deps, registry } = setup();
    await expect(
      invoke(registry, deps, "query", "rooms:list", { status: "Closed" }),
    ).resolves.toHaveLength(1);
    await expect(invoke(registry, deps, "query", "rooms:list", { status: 3 })).rejects.toThrow(
      /argument/i,
    );
    await expect(invoke(registry, deps, "query", "rooms:list", { extra: 1 })).rejects.toThrow(
      /argument/i,
    );
  });

  it("rejects internal functions, wrong kinds and unknown paths from clients", async () => {
    const { deps, registry } = setup();
    await expect(
      invoke(registry, deps, "mutation", "rooms:audit", { roomId: "x" }),
    ).rejects.toThrow(/not found/i);
    await expect(invoke(registry, deps, "mutation", "rooms:list", {})).rejects.toThrow(
      /not found/i,
    );
    await expect(invoke(registry, deps, "query", "rooms:missing", {})).rejects.toThrow(
      /not found/i,
    );
  });

  it("gives queries a read-only database", async () => {
    const { deps, registry } = setup();
    await expect(invoke(registry, deps, "query", "rooms:sneakyWrite", {})).rejects.toThrow();
  });

  it("runs mutations with internal calls and validates v.id table ownership", async () => {
    const { deps, registry, store } = setup();
    const id = await invoke(registry, deps, "mutation", "rooms:create", { title: "B", max: 4 });
    expect((await store.get("rooms", id as string))?.title).toBe("B");
    expect(await store.scan("auditLogs")).toHaveLength(1);
    const error = await invoke(registry, deps, "mutation", "rooms:create", {
      title: "C",
      max: 1,
    }).catch((e) => e);
    expect(error).toBeInstanceOf(ConvexError);
    expect(error.data).toBe("Minimal 2 pemain.");
  });

  it("exposes the verified identity and lets actions run queries", async () => {
    const { deps, registry } = setup({
      subject: "user_1",
      tokenIdentifier: "https://clerk|user_1",
    });
    expect(await invoke(registry, deps, "query", "rooms:whoami", {})).toBe("user_1");
    await expect(invoke(registry, deps, "action", "rooms:ping", {})).resolves.toHaveLength(1);
  });

  it("queues scheduled functions durably instead of running them inline", async () => {
    const { deps, registry, store } = setup();
    await invoke(registry, deps, "mutation", "rooms:later", {});
    const [job] = await store.scan("_scheduled_functions");
    expect(job).toMatchObject({ name: "rooms:audit", state: { kind: "pending" } });
    expect(job.scheduledTime as number).toBeGreaterThan(Date.now());
    expect(await store.scan("auditLogs")).toHaveLength(0);
  });
});
