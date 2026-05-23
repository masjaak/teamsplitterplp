import { describe, expect, it } from "vitest";
import {
  getDisplayName,
  getDisplaySecondary,
  getDisplayRole,
  type PlayerDisplayInput,
} from "./player-display";

// Display-hierarchy contract (per spec):
//   Primary text:    nickname (in-game identity is what matters during mabar)
//   Secondary text:  name · assignedRole
//
// Fallback ladder for the role badge:
//   1. assigned_role   (set by Split Team — the actual role the player will
//                       play in their generated team)
//   2. main_role       (form input)
//   3. secondary_role  (form input, if main is empty)
//   4. ""              (last-resort empty string — never crash)
//
// Fallback ladder for the primary name:
//   1. nickname        (in-game handle — primary identity)
//   2. name            (registration name fallback)
//   3. "—"             (no identity at all — defensive)

describe("getDisplayName — primary identity is nickname", () => {
  it("returns nickname when present", () => {
    expect(
      getDisplayName({
        name: "Reza",
        nickname: "DaddyMissWar",
        main_role: "Midlaner",
      }),
    ).toBe("DaddyMissWar");
  });

  it("falls back to name when nickname is empty", () => {
    expect(
      getDisplayName({ name: "Reza", nickname: "", main_role: "Midlaner" }),
    ).toBe("Reza");
  });

  it("falls back to name when nickname is whitespace", () => {
    expect(
      getDisplayName({ name: "Reza", nickname: "   ", main_role: "Midlaner" }),
    ).toBe("Reza");
  });

  it("returns em-dash if neither name nor nickname present", () => {
    expect(getDisplayName({ name: "", nickname: "", main_role: "" })).toBe(
      "—",
    );
  });
});

describe("getDisplayRole — assigned role takes priority", () => {
  it("returns assigned_role when present", () => {
    expect(
      getDisplayRole({
        name: "Reza",
        nickname: "DaddyMissWar",
        main_role: "Midlaner",
        secondary_role: "Jungler",
        assigned_role: "Goldlaner",
      }),
    ).toBe("Goldlaner");
  });

  it("falls back to main_role when assigned_role missing", () => {
    expect(
      getDisplayRole({
        name: "Reza",
        nickname: "DaddyMissWar",
        main_role: "Midlaner",
        secondary_role: "Jungler",
      }),
    ).toBe("Midlaner");
  });

  it("falls back to secondary_role when both above missing", () => {
    expect(
      getDisplayRole({
        name: "Reza",
        nickname: "DaddyMissWar",
        main_role: "",
        secondary_role: "Jungler",
      }),
    ).toBe("Jungler");
  });

  it("returns empty string when no role is set", () => {
    expect(
      getDisplayRole({ name: "Reza", nickname: "x", main_role: "" }),
    ).toBe("");
  });

  it("does NOT show 'Main / Secondary' once team has been split", () => {
    // Regression: previously roster showed 'Midlaner / Jungler' even
    // after the player had been assigned a single role by the splitter.
    const display = getDisplayRole({
      name: "Reza",
      nickname: "DaddyMissWar",
      main_role: "Midlaner",
      secondary_role: "Jungler",
      assigned_role: "Goldlaner",
    });
    expect(display).not.toContain("/");
    expect(display).toBe("Goldlaner");
  });
});

describe("getDisplaySecondary — 'Name · Role' line", () => {
  it("composes 'Name · AssignedRole' when both are present", () => {
    expect(
      getDisplaySecondary({
        name: "Reza",
        nickname: "DaddyMissWar",
        main_role: "Midlaner",
        assigned_role: "Goldlaner",
      }),
    ).toBe("Reza · Goldlaner");
  });

  it("falls back to main_role for the role half", () => {
    expect(
      getDisplaySecondary({
        name: "Reza",
        nickname: "DaddyMissWar",
        main_role: "Midlaner",
      }),
    ).toBe("Reza · Midlaner");
  });

  it("emits just the role when name is empty", () => {
    expect(
      getDisplaySecondary({
        name: "",
        nickname: "DaddyMissWar",
        main_role: "Midlaner",
      }),
    ).toBe("Midlaner");
  });

  it("emits just the name when role is empty", () => {
    expect(
      getDisplaySecondary({
        name: "Reza",
        nickname: "DaddyMissWar",
        main_role: "",
      }),
    ).toBe("Reza");
  });

  it("returns empty string when both halves are empty", () => {
    expect(
      getDisplaySecondary({ name: "", nickname: "x", main_role: "" }),
    ).toBe("");
  });

  it("does NOT duplicate identity (skips name when name === nickname)", () => {
    // If a user typed the same value into both name and nickname,
    // the secondary line should not say 'Reza · ...' under a primary
    // 'Reza' header — that's redundant.
    expect(
      getDisplaySecondary({
        name: "Reza",
        nickname: "Reza",
        main_role: "Midlaner",
      }),
    ).toBe("Midlaner");
  });
});

describe("PlayerDisplayInput shape", () => {
  it("type accepts both `assigned_role` (snake_case) optional fields", () => {
    const p: PlayerDisplayInput = {
      name: "x",
      nickname: "y",
      main_role: "Midlaner",
      secondary_role: "Jungler",
      assigned_role: "Goldlaner",
    };
    expect(getDisplayRole(p)).toBe("Goldlaner");
  });
});
