import { describe, expect, it } from "vitest";
import { PostgresStore } from "../../supabase/runtime/postgres_store";
import type { Doc } from "../../supabase/runtime/database";

// Fake postgres.js tag: records each documents query and answers from an in-memory table.
function fakeSql(seed: Array<[string, Doc]>) {
  const docs = [...seed];
  const queries: string[] = [];
  const sql = (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.join("?");
    if (!text.includes("plp_runtime.documents")) return Promise.resolve([]);
    queries.push(text.replace(/\s+/g, " ").trim());
    const table = values[0];
    if (text.startsWith("insert")) {
      docs.push([table as string, (values[3] as { json: Doc }).json]);
      return Promise.resolve([]);
    }
    let rows = docs.filter(([t]) => t === table).map(([, d]) => d);
    if (text.includes("convex_id = any"))
      rows = rows.filter((d) => (values[1] as string[]).includes(d._id));
    else if (text.includes("convex_id =")) rows = rows.filter((d) => d._id === values[1]);
    if (text.includes("payload @>")) {
      const contains = (values[1] as { json: Record<string, unknown> }).json;
      rows = rows.filter((d) => Object.entries(contains).every(([k, v]) => d[k] === v));
    }
    return Promise.resolve(rows.map((payload) => ({ payload })));
  };
  sql.json = (json: unknown) => ({ json });
  return { sql, queries };
}

const profiles: Array<[string, Doc]> = Array.from({ length: 20 }, (_, i) => [
  "profiles",
  { _id: `p${i}`, _creationTime: i, clerkUserId: `user_${i}` },
]);

describe("PostgresStore read strategy (2026-11-30 PROD connection exhaustion)", () => {
  it("serves a point get without loading the whole table", async () => {
    const { sql, queries } = fakeSql(profiles);
    const store = new PostgresStore(sql);
    expect((await store.get("profiles", "p3"))?.clerkUserId).toBe("user_3");
    expect(queries).toHaveLength(1);
    expect(queries[0]).toContain("convex_id =");
  });

  it("serves an index lookup with a containment query, not a full table load", async () => {
    const { sql, queries } = fakeSql(profiles);
    const store = new PostgresStore(sql);
    const rows = await store.scan("profiles", [["clerkUserId", "user_7"]]);
    expect(rows.map((d) => d._id)).toEqual(["p7"]);
    expect(queries[0]).toContain("payload @>");
  });

  it("still loads the whole table for an unfiltered scan, then serves later reads from it", async () => {
    const { sql, queries } = fakeSql(profiles);
    const store = new PostgresStore(sql);
    expect(await store.scan("profiles", [])).toHaveLength(20);
    expect((await store.get("profiles", "p4"))?._id).toBe("p4");
    expect(await store.scan("profiles", [["clerkUserId", "user_5"]])).toHaveLength(20);
    expect(queries).toHaveLength(1);
  });

  it("keeps sequential point reads bounded instead of loading every profile (egress guard)", async () => {
    const { sql, queries } = fakeSql(profiles);
    const store = new PostgresStore(sql);
    for (let i = 0; i < 20; i++) expect((await store.get("profiles", `p${i}`))?._id).toBe(`p${i}`);
    // A per-request N+1 full-scan optimization caused hundreds of millions of rows
    // to be returned in production. Sequential reads cost more round trips but must
    // never silently promote into a whole-collection transfer.
    expect(queries).toHaveLength(20);
    expect(queries.every((query) => query.includes("convex_id = any("))).toBe(true);
    expect(store.stats.loadedRows).toBe(0);
  });

  it("batches concurrent point gets into one query instead of loading the table", async () => {
    const { sql, queries } = fakeSql(profiles);
    const store = new PostgresStore(sql);
    const ids = ["p1", "p2", "p2", "missing", ...Array.from({ length: 12 }, (_, i) => `p${i + 3}`)];
    const rows = await Promise.all(
      ids.map(async (id, i) => {
        for (let tick = 0; tick < i % 3; tick++) await Promise.resolve();
        return store.get("profiles", id);
      }),
    );
    expect(rows.map((d) => d?._id)).toEqual(ids.map((id) => (id === "missing" ? undefined : id)));
    expect(rows[1]).not.toBe(rows[2]);
    expect(queries).toHaveLength(1);
    expect(store.stats.loadedRows).toBe(0);
  });

  it("sees its own writes whichever read path is active", async () => {
    const { sql } = fakeSql(profiles);
    const store = new PostgresStore(sql);
    await store.insert("profiles", { _id: "new", _creationTime: 99, clerkUserId: "user_new" });
    await store.scan("profiles", []);
    expect((await store.get("profiles", "new"))?.clerkUserId).toBe("user_new");
  });
});

describe("PostgresStore per-request stats", () => {
  it("counts rows loaded by whole-table reads", async () => {
    const { sql } = fakeSql(profiles);
    const store = new PostgresStore(sql);
    await store.scan("profiles", []);
    await store.get("profiles", "p1");
    expect(store.stats.loadedRows).toBe(20);
    expect(store.stats.calls).toBe(2);
  });
});

describe("PostgresStore read-table tracking", () => {
  it("records every table a request read, and '*' for id-only lookups", async () => {
    const { sql } = fakeSql(profiles);
    const store = new PostgresStore(sql);
    await store.get("profiles", "p1");
    await store.scan("rooms", [["status", "Open"]]);
    await store.get(null, "x");
    expect([...store.tablesRead].sort()).toEqual(["*", "profiles", "rooms"]);
  });
});

describe("PostgresStore ordered pushdown", () => {
  it("serves take(n)/first() on any document table with a limited SQL query", async () => {
    const { sql, queries } = fakeSql(profiles);
    const store = new PostgresStore(sql);
    await store.scanOrdered("profiles", [], [], ["_creationTime"], "desc", 5);
    expect(queries).toHaveLength(1);
    expect(queries[0]).toContain("limit");
  });

  it("uses the already loaded table instead of another query", async () => {
    const { sql, queries } = fakeSql(profiles);
    const store = new PostgresStore(sql);
    await store.scan("profiles", []);
    const rows = await store.scanOrdered("profiles", [], [], ["_creationTime"], "desc", 5);
    expect(queries).toHaveLength(1);
    expect(rows).toHaveLength(20); // exact ordering/limit is applied by database.ts
  });

  it("does not push down string range bounds (DB collation is not Convex byte order)", async () => {
    const { sql, queries } = fakeSql(profiles);
    const store = new PostgresStore(sql);
    await store.scanOrdered(
      "profiles",
      [],
      [["clerkUserId", { op: "gte", value: "user_1" }]],
      ["clerkUserId", "_creationTime"],
      "asc",
      5,
    );
    expect(queries[0]).not.toContain("limit");
  });
});
