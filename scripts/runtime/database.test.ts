import { describe, expect, it } from "vitest";
import { createDatabase, MemoryStore, type Doc } from "../../supabase/runtime/database";

const indexes = {
  rooms: [
    { indexDescriptor: "by_status", fields: ["status"] },
    { indexDescriptor: "by_status_createdAt", fields: ["status", "createdAt"] },
  ],
  players: [{ indexDescriptor: "by_room", fields: ["roomId"] }],
};

function seed(): MemoryStore {
  const store = new MemoryStore();
  const rows: Array<[string, Doc]> = [
    ["rooms", { _id: "r1", _creationTime: 1, status: "Open", createdAt: 30, title: "A" }],
    ["rooms", { _id: "r2", _creationTime: 2, status: "Open", createdAt: 10, title: "B" }],
    ["rooms", { _id: "r3", _creationTime: 3, status: "Closed", createdAt: 20, title: "C" }],
    ["rooms", { _id: "r4", _creationTime: 4, createdAt: 5, title: "D" }],
    ["players", { _id: "p1", _creationTime: 5, roomId: "r1", name: "x" }],
  ];
  for (const [table, doc] of rows) store.load(table, doc);
  return store;
}

describe("Convex-compatible database over a document store", () => {
  it("orders withIndex results by index fields then _creationTime, honouring order()", async () => {
    const db = createDatabase(seed(), indexes);
    const asc = await db
      .query("rooms")
      .withIndex("by_status_createdAt", (q) => q.eq("status", "Open"))
      .collect();
    expect(asc.map((r) => r._id)).toEqual(["r2", "r1"]);
    const desc = await db
      .query("rooms")
      .withIndex("by_status_createdAt", (q) => q.eq("status", "Open"))
      .order("desc")
      .first();
    expect(desc?._id).toBe("r1");
    const range = await db
      .query("rooms")
      .withIndex("by_status_createdAt", (q) => q.eq("status", "Open").gt("createdAt", 10))
      .collect();
    expect(range.map((r) => r._id)).toEqual(["r1"]);
  });

  it("matches missing fields only for eq(field, undefined), and sorts undefined first", async () => {
    const db = createDatabase(seed(), indexes);
    const missing = await db
      .query("rooms")
      .withIndex("by_status", (q) => q.eq("status", undefined))
      .collect();
    expect(missing.map((r) => r._id)).toEqual(["r4"]);
    const all = await db.query("rooms").withIndex("by_status").collect();
    expect(all.map((r) => r._id)).toEqual(["r4", "r3", "r1", "r2"]);
  });

  it("supports filter expressions, take, unique and default _creationTime ordering", async () => {
    const db = createDatabase(seed(), indexes);
    const filtered = await db
      .query("rooms")
      .filter((q) => q.and(q.gte(q.field("createdAt"), 10), q.neq(q.field("title"), "C")))
      .order("desc")
      .take(5);
    expect(filtered.map((r) => r._id)).toEqual(["r2", "r1"]);
    await expect(
      db
        .query("rooms")
        .withIndex("by_status", (q) => q.eq("status", "Open"))
        .unique(),
    ).rejects.toThrow();
    expect(
      await db
        .query("players")
        .withIndex("by_room", (q) => q.eq("roomId", "nope"))
        .unique(),
    ).toBeNull();
  });

  it("paginates with a stable cursor", async () => {
    const db = createDatabase(seed(), indexes);
    const page1 = await db.query("rooms").paginate({ numItems: 2, cursor: null });
    expect(page1.page.map((r) => r._id)).toEqual(["r1", "r2"]);
    expect(page1.isDone).toBe(false);
    const page2 = await db.query("rooms").paginate({ numItems: 2, cursor: page1.continueCursor });
    expect(page2.page.map((r) => r._id)).toEqual(["r3", "r4"]);
    expect(page2.isDone).toBe(true);
  });

  it("writes: insert returns an id, patch removes undefined fields, delete, get, normalizeId", async () => {
    const store = seed();
    const db = createDatabase(store, indexes);
    const id = await db.insert("players", { roomId: "r2", name: "y" });
    expect(typeof id).toBe("string");
    expect((await db.get(id))?.name).toBe("y");
    await db.patch(id, { name: undefined, mood: "ok" });
    const patched = await db.get(id);
    expect(patched).not.toHaveProperty("name");
    expect(patched?.mood).toBe("ok");
    await expect(db.patch(id, { _id: "other" })).rejects.toThrow();
    expect(db.normalizeId("players", id)).toBe(id);
    expect(db.normalizeId("rooms", id)).toBeNull();
    await db.delete(id);
    expect(await db.get(id)).toBeNull();
  });

  it("iterates queries with for-await", async () => {
    const db = createDatabase(seed(), indexes);
    const seen: string[] = [];
    for await (const room of db
      .query("rooms")
      .withIndex("by_status", (q) => q.eq("status", "Open"))) {
      seen.push(room._id as string);
    }
    expect(seen).toEqual(["r1", "r2"]);
  });
});

describe("Convex id encoding", () => {
  it("decodes real source ids and round-trips new ids", async () => {
    const { tableOfId, newId } = await import("../../supabase/runtime/database");
    expect(tableOfId("jd75da1q7qzw5ard9f33nv0w598bgma4")).toBe("rooms");
    expect(tableOfId("j57007s18sw66t5t1gmrj2mcg18bpgft")).toBe("players");
    expect(tableOfId("kx70115yvgaqbf79rk1ac81n7s8c22gn")).toBe("profiles");
    for (const table of ["rooms", "profiles", "hermesEventLog"]) {
      const id = newId(table);
      expect(id).toMatch(/^[0-9a-hjkmnp-tv-z]{32}$/);
      expect(tableOfId(id)).toBe(table);
    }
    expect(tableOfId("not-an-id")).toBeNull();
  });
});
