import { describe, expect, it } from "vitest";
import { getCompleteProfileMode } from "./complete-profile-mode";

// Decides what /complete-profile should do based on the ACTUAL profiles
// table query (getMyProfile), not legacy member-database data.
//   undefined  -> "loading" (query unresolved; never submit yet)
//   null       -> "create"  (no profile → createProfile)
//   object     -> "update"  (profile exists → updateProfile, never create)
describe("getCompleteProfileMode", () => {
  it("undefined (loading) → 'loading'", () => {
    expect(getCompleteProfileMode(undefined)).toBe("loading");
  });

  it("null (resolved, no profile) → 'create'", () => {
    expect(getCompleteProfileMode(null)).toBe("create");
  });

  it("profile object → 'update'", () => {
    expect(getCompleteProfileMode({ _id: "x", ingameNickname: "daddymisswar" })).toBe(
      "update",
    );
  });

  it("treats a profile missing the new display field as 'update' (not create)", () => {
    // The whole bug: an existing row without ingameNicknameDisplay must
    // still be update mode.
    expect(
      getCompleteProfileMode({ _id: "x", ingameNickname: "masjak" }),
    ).toBe("update");
  });
});
