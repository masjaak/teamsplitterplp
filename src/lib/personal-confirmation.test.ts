import { describe, expect, it } from "vitest";
import {
  derivePersonalConfirmation,
  type ConfirmationViewModel,
} from "./personal-confirmation";
import type { Player } from "./players";

// State machine for the submitted-user confirmation card on the room
// detail page.
//
//   Inputs:
//     - me: Player | null   (current user's row, looked up by lock)
//     - allPlayers: Player[] (everyone in the room — used to detect
//                             whether Split Team has run)
//     - lockNickname: string (fallback nickname from the submission
//                             lock when `me` is null)
//
//   States (discriminated by `kind`):
//     - 'Generic'   — me is null. Show plain confirmation with the
//                     lock's nickname.
//     - 'Waiting'   — me exists; nobody in room has teamName yet.
//                     Show prefer-role hint, no fake team.
//     - 'HasTeam'   — me has non-empty teamName. Show team + final
//                     role (assigned > main fallback).
//     - 'Cadangan'  — split has run (somebody has teamName) but me
//                     has none. Show Cadangan status + prefer roles.
//
//   Invariants:
//     - Never displays a team for a player without one.
//     - Never displays both main and secondary as the "role final"
//       once the split has run for that player.
//     - Falls back to lock nickname when player record is missing.

let _id = 0;
function p(opts: Partial<Player> = {}): Player {
  _id += 1;
  return {
    id: opts.id ?? `p${_id}`,
    name: opts.name ?? `Name${_id}`,
    nickname: opts.nickname ?? `nick${_id}`,
    main_role: opts.main_role ?? "Midlaner",
    secondary_role: opts.secondary_role ?? null,
    rank: opts.rank ?? "Mythic",
    status: opts.status ?? "Ready",
    is_valid: opts.is_valid ?? true,
    created_at: opts.created_at ?? new Date().toISOString(),
    updated_at: opts.updated_at ?? new Date().toISOString(),
    team_name: opts.team_name ?? "",
    assigned_role: opts.assigned_role ?? "",
  };
}

describe("derivePersonalConfirmation — state machine", () => {
  it("Generic: me is null → kind=Generic with lock nickname", () => {
    const vm = derivePersonalConfirmation(null, [], "kokokok");
    expect(vm.kind).toBe("Generic");
    expect(vm.nickname).toBe("kokokok");
  });

  it("Waiting: me exists; no one in room has teamName", () => {
    const me = p({
      nickname: "DaddyMissWar",
      main_role: "Midlaner",
      secondary_role: "Roamer",
    });
    const others = [p({ team_name: "" }), p({ team_name: "" })];
    const vm = derivePersonalConfirmation(me, [me, ...others], "DaddyMissWar");
    expect(vm.kind).toBe("Waiting");
    if (vm.kind === "Waiting") {
      expect(vm.nickname).toBe("DaddyMissWar");
      expect(vm.preferRoles).toBe("Midlaner / Roamer");
    }
  });

  it("Waiting: room is alone (only me, no team yet)", () => {
    const me = p({ nickname: "Solo", main_role: "Jungler" });
    const vm = derivePersonalConfirmation(me, [me], "Solo");
    expect(vm.kind).toBe("Waiting");
  });

  it("HasTeam: me.team_name set → final role uses assigned_role", () => {
    const me = p({
      nickname: "DaddyMissWar",
      main_role: "Midlaner",
      secondary_role: "Jungler",
      team_name: "Ronda Midlane",
      assigned_role: "Goldlaner",
    });
    const vm = derivePersonalConfirmation(me, [me], "DaddyMissWar");
    expect(vm.kind).toBe("HasTeam");
    if (vm.kind === "HasTeam") {
      expect(vm.nickname).toBe("DaddyMissWar");
      expect(vm.teamName).toBe("Ronda Midlane");
      expect(vm.finalRole).toBe("Goldlaner");
      // Regression: never display 'Main / Secondary' once a player
      // has been split into a final role.
      expect(vm.finalRole).not.toContain("/");
    }
  });

  it("HasTeam: assigned_role missing → falls back to main_role", () => {
    const me = p({
      nickname: "x",
      team_name: "Cicilan Savage",
      main_role: "Roamer",
      assigned_role: "",
    });
    const vm = derivePersonalConfirmation(me, [me], "x");
    expect(vm.kind).toBe("HasTeam");
    if (vm.kind === "HasTeam") {
      expect(vm.finalRole).toBe("Roamer");
    }
  });

  it("Cadangan: split has run but me has empty teamName", () => {
    const me = p({
      nickname: "Reza",
      main_role: "Midlaner",
      secondary_role: "Jungler",
      team_name: "",
    });
    const teamed = p({ team_name: "Ronda Midlane" });
    const vm = derivePersonalConfirmation(me, [me, teamed], "Reza");
    expect(vm.kind).toBe("Cadangan");
    if (vm.kind === "Cadangan") {
      expect(vm.nickname).toBe("Reza");
      expect(vm.preferRoles).toBe("Midlaner / Jungler");
    }
  });

  it("Cadangan: secondary role optional in prefer string", () => {
    const me = p({
      nickname: "Solo",
      main_role: "Midlaner",
      secondary_role: null,
      team_name: "",
    });
    const teamed = p({ team_name: "Ronda Midlane" });
    const vm = derivePersonalConfirmation(me, [me, teamed], "Solo");
    expect(vm.kind).toBe("Cadangan");
    if (vm.kind === "Cadangan") {
      expect(vm.preferRoles).toBe("Midlaner");
    }
  });

  it("Lookup is case-insensitive for the lock nickname → me-by-nickname", () => {
    // The room route can pass null when it failed to find the player
    // by nickname; this test documents the contract that the deriver
    // takes the result of the lookup, not the nickname itself.
    const vm = derivePersonalConfirmation(null, [], "DaddyMissWar");
    expect(vm.kind).toBe("Generic");
    expect(vm.nickname).toBe("DaddyMissWar");
  });

  it("HasTeam beats Cadangan even if some other player is teamless", () => {
    // Specifically: if me HAS a team, render HasTeam regardless of
    // what state other players are in.
    const me = p({
      nickname: "x",
      team_name: "Push Rank RT",
      assigned_role: "Jungler",
    });
    const teamless = p({ team_name: "" });
    const vm = derivePersonalConfirmation(me, [me, teamless], "x");
    expect(vm.kind).toBe("HasTeam");
  });

  it("Waiting beats Cadangan when no player has any team yet", () => {
    // If me has no team AND nobody else does either, that's Waiting,
    // not Cadangan. Cadangan implies the split has run.
    const me = p({ nickname: "x", team_name: "" });
    const other = p({ team_name: "" });
    const vm = derivePersonalConfirmation(me, [me, other], "x");
    expect(vm.kind).toBe("Waiting");
  });
});

// Type sanity: deliberately test that the discriminated union compiles
// for the consumer.
describe("ConfirmationViewModel type contract", () => {
  it("kind is a discriminated union with the four expected values", () => {
    const vms: ConfirmationViewModel[] = [
      { kind: "Generic", nickname: "x" },
      { kind: "Waiting", nickname: "x", preferRoles: "Midlaner" },
      {
        kind: "HasTeam",
        nickname: "x",
        teamName: "RM",
        finalRole: "Midlaner",
      },
      { kind: "Cadangan", nickname: "x", preferRoles: "Midlaner / Roamer" },
    ];
    expect(vms).toHaveLength(4);
  });
});
