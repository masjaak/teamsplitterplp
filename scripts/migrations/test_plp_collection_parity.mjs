import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const data = JSON.parse(
  await readFile(
    new URL("../../docs/migration/plp-collection-parity-71.json", import.meta.url),
    "utf8",
  ),
);
describe("PLP verified source inventory coverage", () => {
  it("pins all source collections and document counts", () => {
    assert.equal(data.totalCollections, 71);
    assert.equal(data.totalDocuments, 63571);
    assert.equal(data.collections.length, 71);
    assert.equal(
      data.collections.reduce((sum, r) => sum + r.sourceDocuments, 0),
      63571,
    );
    assert.equal(new Set(data.collections.map((r) => r.name)).size, 71);
  });
  it("does not mislabel raw-only collections as migrated application contracts", () => {
    const modeled = data.collections.filter((r) => r.typedTable !== null);
    const rawOnly = data.collections.filter((r) => r.typedTable === null);
    assert.equal(modeled.length, 10);
    assert.equal(rawOnly.length, 61);
    assert.ok(
      modeled.every((r) =>
        ["typed_core_projected", "typed_data_only_dispatch_disabled"].includes(r.contractStatus),
      ),
    );
    assert.equal(
      modeled.find((r) => r.name === "hermesOutboundEvents")?.contractStatus,
      "typed_data_only_dispatch_disabled",
    );
    assert.ok(rawOnly.every((r) => r.contractStatus === "raw_staging_only"));
  });
  it("source manifest contains no PII, credentials, or object paths", () => {
    const names = Object.keys(data.collections[0]).sort();
    assert.deepEqual(names, ["contractStatus", "name", "sourceDocuments", "typedTable"]);
    const serialized = JSON.stringify(data);
    assert.doesNotMatch(serialized, /(?:sk_live_|sb_secret_|postgresql:\/\/|@aws-0-|_storage\/)/i);
  });
});
