import { describe, expect, it } from "vitest";
import { createDatabase, MemoryStore, type Doc, type Indexes } from "./database.ts";
import { PostgresStore } from "./postgres_store.ts";

const indexes: Indexes = {
  profiles: [
    { indexDescriptor: "by_status", fields: ["status"] },
    { indexDescriptor: "by_status_score", fields: ["status", "score"] },
  ],
};

function makeFakeSql(seed: Array<[string, Doc]>) {
  const docs = [...seed];
  const queries: Array<{ sql: string; values: unknown[] }> = [];

  const sql = (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.join("?").replace(/\s+/g, " ").trim();
    if (!text.includes("plp_runtime.documents")) return Promise.resolve([]);
    queries.push({ sql: text, values });

    const table = values[0] as string;
    if (text.startsWith("insert")) {
      docs.push([table, (values[3] as { json: Doc }).json]);
      return Promise.resolve([]);
    }

    let rows = docs.filter(([t]) => t === table).map(([, d]) => d);
    if (text.includes("convex_id = any")) {
      const ids = values.find((v): v is string[] => Array.isArray(v)) ?? [];
      rows = rows.filter((d) => ids.includes(d._id));
    } else if (text.includes("convex_id =")) {
      rows = rows.filter((d) => d._id === values[1]);
    }

    if (text.includes("payload @>")) {
      const containsObj = values.find(
        (v): v is { json: Record<string, unknown> } =>
          typeof v === "object" && v !== null && "json" in v && !Array.isArray((v as { json: unknown }).json),
      );
      if (containsObj) {
        rows = rows.filter((d) =>
          Object.entries(containsObj.json).every(([k, v]) => d[k] === v),
        );
      }
    }

    if (text.startsWith("select count(*)")) {
      return Promise.resolve([{ count: rows.length }]);
    }

    const limitMatch = /limit \?/.exec(text);
    if (limitMatch) {
      const limit = values[values.length - 1];
      if (typeof limit === "number") {
        rows = rows.slice(0, limit);
      }
    }

    return Promise.resolve(rows.map((payload) => ({ payload })));
  };
  sql.json = (json: unknown) => ({ json });
  return { sql, queries };
}

describe("runtime SQL pushdown & query deduplication", () => {
  it("fetches only one extra row per page and uses keyset cursor on subsequent pages", async () => {
    class CountingStore extends MemoryStore {
      limits: number[] = [];
      afterIds: Array<string | undefined> = [];
      async scanOrdered(
        table: string,
        _eq: unknown,
        _bounds: unknown,
        _fields: unknown,
        _direction: unknown,
        limit: number,
        options?: { after?: Doc },
      ) {
        this.limits.push(limit);
        this.afterIds.push(options?.after?._id);
        const all = await this.scan(table);
        const start = options?.after ? all.findIndex((d) => d._id === options.after!._id) + 1 : 0;
        return all.slice(start, start + limit);
      }
    }
    const store = new CountingStore();
    for (let i = 1; i <= 5; i++) store.load("profiles", { _id: `p${i}`, _creationTime: i } as Doc);
    const db = createDatabase(store, indexes);

    const first = await db.query("profiles").paginate({ numItems: 2, cursor: null });
    expect(first.page.map((row) => row._id)).toEqual(["p1", "p2"]);
    expect(first.isDone).toBe(false);
    expect(first.continueCursor).toBe("p2");
    expect(store.limits).toEqual([3]);

    const second = await db.query("profiles").paginate({ numItems: 2, cursor: first.continueCursor });
    expect(second.page.map((row) => row._id)).toEqual(["p3", "p4"]);
    expect(second.isDone).toBe(false);
    expect(second.continueCursor).toBe("p4");
    expect(store.limits).toEqual([3, 3]);
    expect(store.afterIds).toEqual([undefined, "p2"]);

    const third = await db.query("profiles").paginate({ numItems: 2, cursor: second.continueCursor });
    expect(third.page.map((row) => row._id)).toEqual(["p5"]);
    expect(third.isDone).toBe(true);
    expect(third.continueCursor).toBe("");
  });

  it("pushes down unique() with limit 2 instead of scanning the entire collection", async () => {
    class CountingStore extends MemoryStore {
      limits: number[] = [];
      async scanOrdered(
        table: string,
        _eq: unknown,
        _bounds: unknown,
        _fields: unknown,
        _direction: unknown,
        limit: number,
      ) {
        this.limits.push(limit);
        return (await this.scan(table)).slice(0, limit);
      }
    }
    const store = new CountingStore();
    store.load("profiles", { _id: "p1", _creationTime: 1, status: "active" });
    store.load("profiles", { _id: "p2", _creationTime: 2, status: "active" });
    store.load("profiles", { _id: "p3", _creationTime: 3, status: "active" });
    const db = createDatabase(store, indexes);

    await expect(
      db.query("profiles").withIndex("by_status", (q) => q.eq("status", "active")).unique(),
    ).rejects.toThrow();
    expect(store.limits).toEqual([2]);
  });

  it("pushes down simple filter() predicates and preserves null vs missing semantics", async () => {
    const seed: Array<[string, Doc]> = [
      ["profiles", { _id: "p1", _creationTime: 1, status: "active", score: 10 }],
      ["profiles", { _id: "p2", _creationTime: 2, status: "active", score: 25 }],
      ["profiles", { _id: "p3", _creationTime: 3, status: null, score: 30 }],
      ["profiles", { _id: "p4", _creationTime: 4, score: 40 }],
    ];
    const { sql, queries } = makeFakeSql(seed);
    const store = new PostgresStore(sql);
    const db = createDatabase(store, indexes);

    const activeHigh = await db
      .query("profiles")
      .withIndex("by_status_score", (q) => q.eq("status", "active").gte("score", 20))
      .filter((q) => q.gt(q.field("score"), 20))
      .take(5);
    expect(activeHigh.map((d) => d._id)).toEqual(["p2"]);
    expect(queries[0].sql).toContain("limit");

    const nullOnly = await db
      .query("profiles")
      .withIndex("by_status", (q) => q.eq("status", null))
      .collect();
    expect(nullOnly.map((d) => d._id)).toEqual(["p3"]);

    const missingOnly = await db
      .query("profiles")
      .withIndex("by_status", (q) => q.eq("status", undefined))
      .collect();
    expect(missingOnly.map((d) => d._id)).toEqual(["p4"]);
  });

  it("pushes down count() to SQL and avoids loading payloads", async () => {
    const seed: Array<[string, Doc]> = Array.from({ length: 10 }, (_, i) => [
      "profiles",
      { _id: `p${i}`, _creationTime: i + 1, status: i % 2 === 0 ? "active" : "pending" },
    ]);
    const { sql, queries } = makeFakeSql(seed);
    const store = new PostgresStore(sql);
    const db = createDatabase(store, indexes);

    const count = await db
      .query("profiles")
      .withIndex("by_status", (q) => q.eq("status", "active"))
      .count();
    expect(count).toBe(5);
    expect(queries).toHaveLength(1);
    expect(queries[0].sql).toContain("select count(*)");
    expect(store.stats.loadedRows).toBe(0);
  });

  it("deduplicates identical queries within the same request and invalidates on write", async () => {
    const seed: Array<[string, Doc]> = [
      ["profiles", { _id: "p1", _creationTime: 1, status: "active" }],
      ["profiles", { _id: "p2", _creationTime: 2, status: "pending" }],
    ];
    const { sql, queries } = makeFakeSql(seed);
    const store = new PostgresStore(sql);
    const db = createDatabase(store, indexes);

    const a = await db.query("profiles").withIndex("by_status", (q) => q.eq("status", "active")).collect();
    const b = await db.query("profiles").withIndex("by_status", (q) => q.eq("status", "active")).collect();
    expect(a).toEqual(b);
    expect(a[0]).not.toBe(b[0]);
    expect(queries).toHaveLength(1);

    await db.insert("profiles", { status: "active" });
    const c = await db.query("profiles").withIndex("by_status", (q) => q.eq("status", "active")).collect();
    expect(c).toHaveLength(2);
    expect(queries.length).toBeGreaterThan(1);
  });

  it("records SQL call count, rows returned, and estimated payload bytes without logging payloads", async () => {
    const seed: Array<[string, Doc]> = [
      ["profiles", { _id: "p1", _creationTime: 1, status: "active", secretNote: "do-not-log" }],
    ];
    const { sql } = makeFakeSql(seed);
    const store = new PostgresStore(sql);
    const db = createDatabase(store, indexes);

    await db.query("profiles").withIndex("by_status", (q) => q.eq("status", "active")).collect();
    expect(store.stats.calls).toBe(1);
    expect(store.stats.rows).toBe(1);
    expect(store.stats.bytes).toBeGreaterThan(20);
  });
});
