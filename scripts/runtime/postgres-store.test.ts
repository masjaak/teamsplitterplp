import { describe, expect, it } from "vitest";
import { PostgresStore } from "../../supabase/runtime/postgres_store";
import type { Doc } from "../../supabase/runtime/database";

// Fake postgres.js tag: records each documents query and answers from an in-memory table.
function fakeSql(docs: Array<[string, Doc]>) {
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
    if (text.includes("convex_id =")) rows = rows.filter((d) => d._id === values[1]);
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

  it("switches to one full load when a request keeps reading the same table (N+1 guard)", async () => {
    const { sql, queries } = fakeSql(profiles);
    const store = new PostgresStore(sql);
    for (let i = 0; i < 20; i++) expect((await store.get("profiles", `p${i}`))?._id).toBe(`p${i}`);
    expect(queries.length).toBeLessThan(12);
  });

  it("sees its own writes whichever read path is active", async () => {
    const { sql } = fakeSql(profiles);
    const store = new PostgresStore(sql);
    await store.insert("profiles", { _id: "new", _creationTime: 99, clerkUserId: "user_new" });
    await store.scan("profiles", []);
    expect((await store.get("profiles", "new"))?.clerkUserId).toBe("user_new");
  });
});
