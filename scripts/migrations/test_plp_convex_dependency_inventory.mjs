import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  shouldIgnoreFile,
  summarizeText,
  inventory,
  collectApiReferences,
} from "./plp_convex_dependency_inventory.mjs";

describe("PLP migration dependency inventory", () => {
  it("ignores tests/generated but keeps real runtime modules", () => {
    assert.equal(shouldIgnoreFile("rooms.test.ts"), true);
    assert.equal(shouldIgnoreFile("routeTree.gen.ts"), true);
    assert.equal(shouldIgnoreFile("room.$roomCode.tsx"), false);
    assert.equal(shouldIgnoreFile("test_worker.mjs"), true);
    assert.equal(shouldIgnoreFile("worker.test.mjs"), true);
  });

  it("finds anyApi aliases and literal indexed references without counting comments", () => {
    const result = collectApiReferences(
      `
      import { anyApi as loose } from "convex/server";
      const authApi = loose.auth as any;
      authApi.loginAdmin;
      loose["rooms"]["listRooms"];
      // api.profiles.fakeComment
      const label = "anyApi.rooms.fakeString";
    `,
      "fixture.ts",
    );
    assert.deepEqual(
      result.static.map((r) => [r.module, r.operation]),
      [
        ["auth", "loginAdmin"],
        ["rooms", "listRooms"],
      ],
    );
    assert.equal(result.dynamic.length, 0);
  });

  it("keeps unresolved computed calls visible for manual migration", () => {
    const result = collectApiReferences(
      "anyApi[domain][operation]; internal.jobs[name];",
      "fixture.ts",
    );
    assert.equal(result.static.length, 0);
    assert.equal(result.dynamic.length, 2);
    assert.deepEqual(
      result.dynamic.map((r) => r.namespace),
      ["anyApi", "internal"],
    );
  });

  it("reports parse gaps and renamed backend registration builders", () => {
    assert.ok(collectApiReferences("anyApi[]", "broken-index.ts").parseErrors > 0);
    assert.ok(collectApiReferences("export const broken = (", "broken.ts").parseErrors > 0);
    const parsed = collectApiReferences(
      'import { query as publicQuery } from "./_generated/server"; export const list=publicQuery({handler:()=>[]}); const url=env.CONVEX_URL;',
      "rooms.ts",
    );
    assert.equal(parsed.registrations[0].kind, "query");
    assert.equal(parsed.environment[0].name, "CONVEX_URL");
  });

  it("detects relevant client and server Convex dependencies", () => {
    const a = summarizeText(
      'import { useQuery } from "convex/react"; useQuery(api.rooms.listRooms);',
      {
        import: /from\s*["']convex\/react["']/g,
        query: /useQuery\s*\(/g,
      },
    );
    assert.deepEqual(a, { import: 1, query: 1 });
    const b = summarizeText('const x = ctx.db.query("rooms");', { database: /ctx\.db\./g });
    assert.equal(b.database, 1);
  });

  it("enforces nonempty source inventory when a Convex call remains", async () => {
    const root = await mkdtemp(join(tmpdir(), "plp-audit-"));
    try {
      await mkdir(join(root, "src", "lib"), { recursive: true });
      await mkdir(join(root, "convex"), { recursive: true });
      await writeFile(
        join(root, "src", "lib", "sample.ts"),
        'import { useQuery } from "convex/react";\nexport const x = () => useQuery(api.rooms.listRooms);\n',
      );
      await writeFile(
        join(root, "convex", "rooms.ts"),
        'import { query } from "./_generated/server";\nexport const r = (ctx) => ctx.db.query("rooms");\n',
      );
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

  it("includes operational scripts, environment bindings and registered backend endpoints", async () => {
    const root = await mkdtemp(join(tmpdir(), "plp-ops-audit-"));
    try {
      for (const dir of ["scripts", "convex", "src"]) await mkdir(join(root, dir));
      await writeFile(
        join(root, "scripts", "worker.mjs"),
        'import { ConvexHttpClient } from "convex/browser"; const url=process.env["CONVEX_URL"]; client.action(anyApi.hermesOps.heartbeat, {});',
      );
      await writeFile(
        join(root, "scripts", "test_worker.mjs"),
        'import { ConvexHttpClient } from "convex/browser";',
      );
      await writeFile(
        join(root, "convex", "rooms.ts"),
        'import { query, internalMutation } from "./_generated/server"; export const listRooms=query({handler:()=>[]}); export const close=internalMutation({handler:()=>null});',
      );
      const report = await inventory(root);
      assert.equal(report.totals.operations.affectedFiles, 1);
      assert.equal(report.operationalApiContractInventory.distinctStaticOperations, 1);
      assert.ok(report.environmentBindings.some((r) => r.name === "CONVEX_URL"));
      assert.deepEqual(
        report.registeredBackendOperations.map((r) => [r.module, r.operation, r.kind]),
        [
          ["rooms", "listRooms", "query"],
          ["rooms", "close", "internalMutation"],
        ],
      );
      assert.equal(report.productionSupabaseCutoverReadyByDependencyCheck, false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("maps literal Convex database collection references to backend files and operations", async () => {
    const root = await mkdtemp(join(tmpdir(), "plp-collection-uses-"));
    try {
      await mkdir(join(root, "scripts"), { recursive: true });
      await mkdir(join(root, "convex"), { recursive: true });
      await mkdir(join(root, "src"), { recursive: true });
      await writeFile(
        join(root, "convex", "rooms.ts"),
        'export const read = (ctx) => ctx.db.query("rooms");\n' +
          'export const insert = (ctx) => ctx.db.insert("players", {});\n' +
          "export const dynamic = (ctx, table) => ctx.db.query(table);\n",
      );

      const report = await inventory(root);

      assert.deepEqual(report.collectionUsageInventory, [
        {
          collection: "players",
          references: 1,
          files: ["convex/rooms.ts"],
          operations: ["insert"],
        },
        { collection: "rooms", references: 1, files: ["convex/rooms.ts"], operations: ["query"] },
      ]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
