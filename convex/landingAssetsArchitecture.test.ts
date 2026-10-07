import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const facadePath = join(root, "convex/landingAssets.ts");
const facade = readFileSync(facadePath, "utf8");

const registeredAPIs = [
  "listPublic",
  "listAdmin",
  "health",
  "generateUploadUrl",
  "getUpcomingEventInitializationStatus",
  "initializeUpcomingEventSlides",
  "listUpcomingEventAdmin",
  "listUpcomingEventPublic",
  "createUpcomingEventSlide",
  "updateUpcomingEventSlide",
  "setUpcomingEventSlideImage",
  "setUpcomingEventSlideActive",
  "deleteUpcomingEventSlide",
  "reorderUpcomingEventSlides",
  "upsert",
  "removeImage",
];

describe("Landing Assets backend architecture", () => {
  it("keeps all public API registrations in a bounded compatibility facade", () => {
    const registrations = [...facade.matchAll(/export const (\w+) = (?:query|mutation)\(/g)]
      .map(([, name]) => name)
      .sort();
    expect(registrations).toEqual([...registeredAPIs].sort());
    expect(facade.split("\n").length).toBeLessThanOrEqual(700);
  });

  it("keeps image and event projection helpers in plain internal modules", () => {
    for (const path of [
      "convex/landingAssetTypes.ts",
      "convex/landingAssetImageProjection.ts",
      "convex/landingUpcomingEventProjection.ts",
    ]) {
      expect(existsSync(join(root, path)), path).toBe(true);
      const source = readFileSync(join(root, path), "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(300);
      expect(source, path).not.toMatch(/\b(?:query|mutation|action|internalQuery|internalMutation|internalAction)\(\{/);
      expect(source, path).not.toMatch(/from ["']\.\/landingAssets["']/);
    }
  });
});
