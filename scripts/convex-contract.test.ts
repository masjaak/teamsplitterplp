import { describe, expect, it } from "vitest";
import {
  collectCriticalAnyApiReferences,
  collectGeneratedApiReferences,
  collectMemberVerificationContractViolations,
  collectExportedFunctions,
  findMissingReferences,
} from "./convex-contract-lib.mjs";

describe("critical Convex contract check", () => {
  it("reports a frontend function absent from its backend module", () => {
    const references = collectCriticalAnyApiReferences(
      "useQuery(anyApi.profiles.getMyProfile, {}); useMutation(anyApi.profiles.missingMutation);",
    );
    const exportsByModule = new Map([
      ["profiles", collectExportedFunctions("export const getMyProfile = query({});")],
    ]);
    expect(findMissingReferences(references, exportsByModule)).toEqual([
      "profiles.missingMutation",
    ]);
  });

  it("ignores non-critical modules during the Phase 1 inventory", () => {
    expect(collectCriticalAnyApiReferences("anyApi.analytics.recordEvent")).toEqual([]);
  });

  it("tracks generated API references so disappearing functions still fail the contract", () => {
    expect(
      collectGeneratedApiReferences(
        "useQuery(api.profiles.getMemberVerificationCounts, {}); api.analytics.recordEvent;",
      ),
    ).toEqual(["profiles.getMemberVerificationCounts"]);
  });

  it("rejects untyped Member Verification contracts", () => {
    expect(
      collectMemberVerificationContractViolations(
        "useQuery(anyApi.profiles.getMemberVerificationCounts) as unknown; type MutationResult = {}",
      ),
    ).toEqual([
      "reintroduces anyApi.profiles",
      "contains an unsafe cast",
      "manually declares a backend mutation response",
    ]);
  });
});
