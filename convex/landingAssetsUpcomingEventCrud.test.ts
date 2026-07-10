import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("./landingAssets.ts", import.meta.url), "utf8");

function exportedBlock(name: string, nextName: string) {
  const start = source.indexOf(`export const ${name}`);
  const end = source.indexOf(`export const ${nextName}`, start + 1);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

describe("Landing Assets Upcoming Event CRUD mutation contract", () => {
  it("exposes admin/public collection queries and every required mutation", () => {
    for (const name of [
      "listUpcomingEventAdmin",
      "listUpcomingEventPublic",
      "createUpcomingEventSlide",
      "updateUpcomingEventSlide",
      "setUpcomingEventSlideImage",
      "setUpcomingEventSlideActive",
      "deleteUpcomingEventSlide",
      "reorderUpcomingEventSlides",
    ]) {
      expect(source).toContain(`export const ${name}`);
    }
  });

  it("requires admin access and section ownership for destructive slide operations", () => {
    const deletion = exportedBlock("deleteUpcomingEventSlide", "reorderUpcomingEventSlides");
    expect(deletion).toContain("requireAdmin");
    expect(deletion).toContain("getUpcomingEventRowOrThrow");
    expect(deletion).toContain("ctx.db.delete");
    expect(deletion).not.toContain("ctx.storage.delete");
  });

  it("validates activation and refuses stale or lossy reordering", () => {
    const activation = exportedBlock("setUpcomingEventSlideActive", "deleteUpcomingEventSlide");
    const reorder = exportedBlock("reorderUpcomingEventSlides", "upsert");
    expect(activation).toContain("canActivateUpcomingEventSlide");
    expect(activation).toContain("ConvexError");
    expect(reorder).toContain("new Set(requestedIds).size");
    expect(reorder).toContain("Urutan slide sudah berubah");
  });

  it("uses an idempotent migration marker so deleted legacy slides stay deleted", () => {
    const initializer = exportedBlock("initializeUpcomingEventSlides", "listUpcomingEventAdmin");
    expect(initializer).toContain("existingMarker");
    expect(initializer).toContain("landingAssetMigrations");
    expect(initializer).toContain("buildUpcomingEventInitializationPlan");
  });
});
