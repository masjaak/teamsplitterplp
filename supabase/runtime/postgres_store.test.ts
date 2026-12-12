import { describe, expect, it } from "vitest";
import { PostgresStore } from "./postgres_store.ts";
import type { Doc } from "./database.ts";

type QueryRecord = { sql: string; params: unknown[] };

function fixture() {
  const docs: Doc[] = Array.from({ length: 14 }, (_, i) => ({
    _id: `member_${i}`,
    _creationTime: i + 1,
    name: `Member ${i}`,
  }));
  const queries: QueryRecord[] = [];
  const sql = (strings: TemplateStringsArray, ...params: unknown[]) => {
    const statement = strings.join("?");
    // Whole-table loads first read a collection version; a fresh value per call never hits the shared cache.
    if (statement.includes("hashtext")) return Promise.resolve([{ version: String(Math.random()) }]);
    queries.push({ sql: statement, params });
    if (statement.includes("convex_id = any(")) {
      const ids = params.find((value): value is string[] => Array.isArray(value)) ?? [];
      return Promise.resolve(
        docs.filter((doc) => ids.includes(doc._id)).map((payload) => ({ payload })),
      );
    }
    if (
      statement.includes("select payload from plp_runtime.documents") &&
      statement.includes("where collection_name = ") &&
      !statement.includes("convex_id")
    ) {
      return Promise.resolve(docs.map((payload) => ({ payload })));
    }
    throw new Error(`Unexpected SQL in regression fixture: ${statement}`);
  };
  return { docs, queries, store: new PostgresStore(sql), };
}

describe("PostgresStore bounded member reads (egress regression)", () => {
  it("writes Admin sessions to the Neon auth tables only when explicitly enabled", async () => {
    const statements: string[] = [];
    const sql = (strings: TemplateStringsArray) => {
      statements.push(strings.join(" "));
      return Promise.resolve([]);
    };
    const session: Doc = {
      _id: "session1",
      _creationTime: 10,
      token: "a".repeat(64),
      adminId: "admin1",
      expiresAt: 100,
      createdAt: 10,
    };
    await expect(new PostgresStore(sql).insert("adminSessions", session)).rejects.toThrow("read-only");
    await new PostgresStore(sql, true).insert("adminSessions", session);
    expect(statements[0]).toContain("plp_app.admin_sessions");
    expect(statements[0]).toContain("sha256(convert_to(");
  });
  it("uses the canonical phone expression lookup instead of a profile collection scan", async () => {
    const queries: string[] = [];
    const sql = (strings: TemplateStringsArray) => {
      const statement = strings.join(" ");
      queries.push(statement);
      return Promise.resolve([{ payload: { _id: "p1", whatsappPhoneNormalized: "6281234567890" } }]);
    };
    const store = new PostgresStore(sql);
    await expect(store.scanRaw("profiles", [["whatsappPhoneNormalized", "6281234567890"]]))
      .resolves.toMatchObject([{ _id: "p1" }]);
    expect(queries).toHaveLength(1);
    expect(queries[0]).toContain("payload->>'whatsappPhoneNormalized'");
    expect(queries[0]).not.toContain("payload @>");
  });
  it("keeps 14 sequential point lookups bounded instead of switching to a collection read", async () => {
    const { docs, queries, store } = fixture();
    for (const doc of docs) {
      expect(await store.getRaw("memberProfiles", doc._id)).toEqual(doc);
    }
    expect(queries).toHaveLength(docs.length);
    expect(queries.every((query) => query.sql.includes("convex_id = any("))).toBe(true);
    expect(store.stats.loadedRows).toBe(0);
  });

  it("coalesces 14 concurrent point reads into one bounded SQL query", async () => {
    const { docs, queries, store } = fixture();
    const values = await Promise.all(docs.map((doc) => store.getRaw("memberProfiles", doc._id)));
    expect(values).toEqual(docs);
    expect(queries).toHaveLength(1);
    expect(queries[0].sql).toContain("convex_id = any(");
    expect(store.stats.loadedRows).toBe(0);
  });

  it("still supports an explicitly requested full scan and reuses that loaded table", async () => {
    const { docs, queries, store } = fixture();
    expect(await store.scanRaw("memberProfiles", [])).toEqual(docs);
    expect(store.stats.loadedRows).toBe(docs.length);
    expect(queries).toHaveLength(1);
    expect(queries[0].sql).not.toContain("convex_id = any(");
    expect(await store.getRaw("memberProfiles", docs[1]._id)).toEqual(docs[1]);
    expect(queries).toHaveLength(1);
  });
});

it("records touched document collections for selective invalidation", async () => {
  const sql = Object.assign(async () => [{ payload: { _id: "x" } }], { json: (x: unknown) => x });
  const store = new PostgresStore(sql);
  expect([...store.tablesWritten]).toEqual([]);
  await store.insert("rooms", { _id: "x", _creationTime: 1 });
  await store.replace("profiles", { _id: "x", _creationTime: 1 });
  await store.delete("rooms", "x");
  expect([...store.tablesWritten].sort()).toEqual(["profiles", "rooms"]);
});
