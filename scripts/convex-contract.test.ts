import { describe, expect, it } from "vitest";
import {
  collectLandingAssetAnyApiReferences,
  collectLandingAssetGeneratedApiReferences,
  collectLandingAssetUnsafeCasts,
  collectCriticalAnyApiReferences,
  collectAnyApiReferences,
  collectExportedFunctions,
  findMissingLandingAssetGeneratedReferences,
  findMissingReferences,
} from "./convex-contract-lib.mjs";

describe("critical Convex contract check", () => {
  it("collects frontend Convex calls outside the curated critical-module list", () => {
    expect(collectAnyApiReferences("anyApi.analytics.recordEvent; anyApi.auth.getCurrentAdmin"))
      .toEqual(["analytics.recordEvent", "auth.getCurrentAdmin"]);
  });

  it("reports a frontend function absent from its backend module", () => {
    const references = collectCriticalAnyApiReferences(
      "useQuery(anyApi.profiles.getMyProfile, {}); useMutation(anyApi.profiles.missingMutation);",
    );
    const exportsByModule = new Map([
      ["profiles", collectExportedFunctions("export const getMyProfile = query({});")],
    ]);
    expect(findMissingReferences(references, exportsByModule)).toEqual(["profiles.missingMutation"]);
  });

  it("ignores non-critical modules during the Phase 1 inventory", () => {
    expect(collectCriticalAnyApiReferences("anyApi.analytics.recordEvent")).toEqual([]);
  });

  it("rejects anyApi in migrated Landing Assets callers", () => {
    expect(
      collectLandingAssetAnyApiReferences(
        "useQuery(anyApi.landingAssets.listPublic, {}); useMutation(api.landingAssets.upsert);",
      ),
    ).toEqual(["landingAssets.listPublic"]);
  });

  it("requires generated Landing Assets paths to exist in the backend module", () => {
    const references = collectLandingAssetGeneratedApiReferences(
      "useQuery(api.landingAssets.listPublic, {}); useMutation(api.landingAssets.missingMutation);",
    );
    const exports = collectExportedFunctions("export const listPublic = query({});");

    expect(findMissingLandingAssetGeneratedReferences(references, exports)).toEqual([
      "landingAssets.missingMutation",
    ]);
  });

  it("rejects unsafe casts in migrated Landing Assets callers", () => {
    expect(
      collectLandingAssetUnsafeCasts(
        "const result = value as any; const typed = value as unknown as { id: string };",
      ),
    ).toEqual(["as any", "unknown as"]);
  });
});
