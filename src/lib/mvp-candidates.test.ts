import { describe, expect, it } from "vitest";
import { getMvpCandidates } from "./mvp-candidates";
import type { Player } from "./players";

// State machine for the MVP candidate list:
//
//   Inputs:
//     match  — minimal subset of the bracket-match row containing
//              teamAName + teamBName.
//     players — the room's full player list (from the admin dashboard).
//
//   Output:
//     Players who:
//       1. belong to teamA OR teamB (by team_name match)
//       2. are NOT in an excluded operational status (Batal / No-show)
//       3. are valid (is_valid !== false)
//
//   Sort:
//     Stable: teamA players first, then teamB players. Within each
//     team, sorted by created_at ascending so the same options appear
//     in the same order across reloads.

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
    created_at:
      opts.created_at ?? new Date(2026, 0, _id).toISOString(),
    updated_at:
      opts.updated_at ?? new Date(2026, 0, _id).toISOString(),
    team_name: opts.team_name ?? "",
    assigned_role: opts.assigned_role ?? "",
  };
}

const matchOf = (a?: string, b?: string) => ({
  teamAName: a,
  teamBName: b,
});

describe("getMvpCandidates", () => {
  it("returns only players from teamA or teamB", () => {
    const a1 = p({ team_name: "RM" });
    const a2 = p({ team_name: "RM" });
    const b1 = p({ team_name: "SL" });
    const other = p({ team_name: "BT" }); // different match
    const cad = p({ team_name: "" }); // unassigned
    const out = getMvpCandidates(matchOf("RM", "SL"), [
      a1,
      a2,
      b1,
      other,
      cad,
    ]);
    expect(out.map((x) => x.id).sort()).toEqual(
      [a1.id, a2.id, b1.id].sort(),
    );
  });

  it("excludes Batal and No-show players", () => {
    const ok = p({ team_name: "RM", status: "Ready" });
    const batal = p({ team_name: "RM", status: "Batal" });
    const noshow = p({ team_name: "SL", status: "No-show" });
    const out = getMvpCandidates(matchOf("RM", "SL"), [ok, batal, noshow]);
    expect(out.map((x) => x.id)).toEqual([ok.id]);
  });

  it("excludes is_valid=false players", () => {
    const ok = p({ team_name: "RM" });
    const invalid = p({ team_name: "RM", is_valid: false });
    const out = getMvpCandidates(matchOf("RM", "SL"), [ok, invalid]);
    expect(out.map((x) => x.id)).toEqual([ok.id]);
  });

  it("teamA players come before teamB players in the output", () => {
    const a1 = p({ team_name: "RM", created_at: "2026-01-05T00:00:00Z" });
    const b1 = p({ team_name: "SL", created_at: "2026-01-01T00:00:00Z" });
    const a2 = p({ team_name: "RM", created_at: "2026-01-03T00:00:00Z" });
    const out = getMvpCandidates(matchOf("RM", "SL"), [b1, a1, a2]);
    // teamA first regardless of input order — within teamA, by
    // created_at ascending.
    expect(out.map((x) => x.team_name)).toEqual(["RM", "RM", "SL"]);
    expect(out.slice(0, 2).map((x) => x.id)).toEqual([a2.id, a1.id]);
  });

  it("missing teamA/teamB names → empty list (defensive)", () => {
    const someone = p({ team_name: "RM" });
    expect(
      getMvpCandidates(matchOf(undefined, undefined), [someone]),
    ).toEqual([]);
    expect(getMvpCandidates(matchOf("RM", undefined), [someone])).toHaveLength(
      1,
    );
    expect(getMvpCandidates(matchOf(undefined, "RM"), [someone])).toHaveLength(
      1,
    );
  });

  it("empty player list → empty output", () => {
    expect(getMvpCandidates(matchOf("RM", "SL"), [])).toEqual([]);
  });

  it("does not mutate the input array", () => {
    const players = [p({ team_name: "RM" }), p({ team_name: "SL" })];
    const before = players.map((x) => x.id);
    getMvpCandidates(matchOf("RM", "SL"), players);
    const after = players.map((x) => x.id);
    expect(after).toEqual(before);
  });

  it("regression: same call with same data returns identical output", () => {
    const players = [
      p({ team_name: "RM" }),
      p({ team_name: "SL" }),
      p({ team_name: "RM" }),
    ];
    const a = getMvpCandidates(matchOf("RM", "SL"), players);
    const b = getMvpCandidates(matchOf("RM", "SL"), players);
    expect(a.map((x) => x.id)).toEqual(b.map((x) => x.id));
  });
});
