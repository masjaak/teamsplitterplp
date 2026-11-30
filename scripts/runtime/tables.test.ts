import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TABLE_NUMBERS } from "../../supabase/runtime/tables";
import { createDatabase, MemoryStore, newId, tableOfId } from "../../supabase/runtime/database";

// Regression: tournamentSquads had no table number, so newId() threw
// "Unknown table tournamentSquads" and every squad submit returned Server Error on PROD.
const schemaTables = readdirSync("convex")
  .filter((f) => f.endsWith(".ts") && !f.includes(".test."))
  .flatMap((f) => [...readFileSync(`convex/${f}`, "utf8").matchAll(/(\w+):\s*defineTable\(/g)].map((m) => m[1]));

describe("runtime table numbers", () => {
  it("cover every Convex schema table", () => {
    expect(schemaTables.length).toBeGreaterThan(50);
    expect(schemaTables.filter((name) => TABLE_NUMBERS[name] === undefined)).toEqual([]);
  });

  it("are unique so ids decode to one table", () => {
    const numbers = Object.values(TABLE_NUMBERS);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it("round-trip new tournamentSquads ids", () => {
    expect(tableOfId(newId("tournamentSquads"))).toBe("tournamentSquads");
  });

  it("insert and read back a squad through the runtime database", async () => {
    const indexes = { tournamentSquads: [{ indexDescriptor: "by_tournament", fields: ["tournamentId"] }] };
    const db = createDatabase(new MemoryStore(), indexes);
    const id = await db.insert("tournamentSquads", { tournamentId: "t1", name: "Alpha", status: "pending" });
    expect((await db.get(id))?.name).toBe("Alpha");
    const rows = await db.query("tournamentSquads").withIndex("by_tournament", (q) => q.eq("tournamentId", "t1")).collect();
    expect(rows.map((r) => r._id)).toEqual([id]);
  });
});
