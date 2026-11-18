import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
 shouldIgnoreFile, summarizeText, inventory,
} from "./plp_convex_dependency_inventory.mjs";

describe("PLP migration dependency inventory", () => {
  it("ignores tests/generated but keeps real runtime modules", () => {
    assert.equal(shouldIgnoreFile("rooms.test.ts"), true);
    assert.equal(shouldIgnoreFile("routeTree.gen.ts"), true);
    assert.equal(shouldIgnoreFile("room.$roomCode.tsx"), false);
  });

  it("detects relevant client and server Convex dependencies", () => {
    const a = summarizeText('import { useQuery } from "convex/react"; useQuery(api.rooms.listRooms);', {
      import: /from\s*["']convex\/react["']/g, query: /useQuery\s*\(/g,
    });
    assert.deepEqual(a, { import: 1, query: 1 });
    const b = summarizeText('const x = ctx.db.query("rooms");', { database: /ctx\.db\./g });
    assert.equal(b.database, 1);
  });

  it("enforces nonempty source inventory when a Convex call remains", async () => {
    const root = await mkdtemp(join(tmpdir(), "plp-audit-"));
    try {
      await mkdir(join(root, "src", "lib"), { recursive: true });
      await mkdir(join(root, "convex"), { recursive: true });
      await writeFile(join(root, "src", "lib", "sample.ts"), 'import { useQuery } from "convex/react";\nexport const x = () => useQuery(api.rooms.listRooms);\n');
      await writeFile(join(root, "convex", "rooms.ts"), 'import { query } from "./_generated/server";\nexport const r = (ctx) => ctx.db.query("rooms");\n');
      await writeFile(join(root, "convex", "rooms.test.ts"), "const skip = true;");
      const report = await inventory(root);
      assert.equal(report.productionSupabaseCutoverReadyByDependencyCheck, false);
      assert.equal(report.totals.frontend.affectedFiles, 1);
      assert.equal(report.totals.backend.affectedFiles, 1);
      assert.equal(report.totals.frontend.matches.reactiveQuery, 1);
      assert.equal(report.totals.backend.matches.convexDatabase, 1);
      assert.equal(report.clientApiContractInventory.distinctModules, 1);
      assert.equal(report.clientApiContractInventory.distinctStaticOperations, 1);
      assert.equal(report.clientApiContractInventory.referenceOccurrences, 1);
      assert.deepEqual(report.clientApiContractInventory.mostReferencedOperations[0], {
        module: "rooms",
        operation: "listRooms",
        references: 1,
        impactedFiles: 1,
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("an all-Supabase test tree passes the static dependency gate", async () => {
    const root = await mkdtemp(join(tmpdir(), "plp-empty-"));
    try {
      await mkdir(join(root, "src"), { recursive: true });
      await mkdir(join(root, "convex"), { recursive: true });
      await writeFile(join(root, "src", "read.ts"), "export const x = () => fetch('/api/rooms');");
      const report = await inventory(root);
      assert.equal(report.productionSupabaseCutoverReadyByDependencyCheck, true);
      assert.equal(report.clientApiContractInventory.distinctStaticOperations, 0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
