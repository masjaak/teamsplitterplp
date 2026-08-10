import { describe, expect, it } from "vitest";
import { splitTeams, splitTeamsIncremental } from "./team-splitter";
import { CORE_ROLES, type Player, type Rank, type Status, type Role } from "./players";

// Build a deterministic test player. Lets each test specify only the
// fields that matter for what it's verifying.
let _id = 0;
function p(
  opts: {
    name?: string;
    nickname?: string;
    main_role?: Role;
    secondary_role?: Role | null;
    rank?: Rank;
    status?: Status;
    is_valid?: boolean;
  } = {},
): Player {
  _id += 1;
  return {
    id: `p${_id}`,
    name: opts.name ?? `Player${_id}`,
    nickname: opts.nickname ?? `nick${_id}`,
    main_role: opts.main_role ?? "Midlaner",
    secondary_role: opts.secondary_role ?? null,
    rank: opts.rank ?? "Mythic",
    status: opts.status ?? "Ready",
    is_valid: opts.is_valid ?? true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    team_name: "",
    assigned_role: "",
  };
}

// Build N players with a balanced role mix so the splitter can fill
// every slot without "Forced" warnings. Cycles through CORE_ROLES.
function makePlayers(n: number): Player[] {
  return Array.from({ length: n }, (_, i) => p({ main_role: CORE_ROLES[i % CORE_ROLES.length] }));
}

describe("splitTeams — strict 5v5 invariant", () => {
  // State machine for the splitter's count contract:
  //
  //   States:    Empty, OneTeamShort (<5), Multiples (>=5)
  //   Events:    splitTeams(N players)
  //   Outputs:
  //     Empty           → { teams: [], waiting: pool }
  //     OneTeamShort    → { teams: [], waiting: pool }
  //     Multiples       → { teams: floor(N/5), waiting: N - 5*teams }
  //
  //   Invariant (the bug we're regression-testing here):
  //     - Every team in the result has EXACTLY 5 filled slots.
  //     - waitingList.length === N - 5 * teamCount.
  //     - No player appears in two teams; no player appears as both
  //       team-member and waiting-list.

  it("23 valid players → 4 teams of 5 + 3 reserve (no 6-player team)", () => {
    const players = makePlayers(23);
    const result = splitTeams(players);

    expect(result.teams).toHaveLength(4);
    expect(result.waitingList).toHaveLength(3);

    for (const team of result.teams) {
      const filled = team.slots.filter((s) => s.player !== null);
      expect(filled).toHaveLength(5);
    }
  });

  it("10 valid players → 2 teams of 5 + 0 reserve", () => {
    const result = splitTeams(makePlayers(10));
    expect(result.teams).toHaveLength(2);
    expect(result.waitingList).toHaveLength(0);
    for (const team of result.teams) {
      expect(team.slots.filter((s) => s.player).length).toBe(5);
    }
  });

  it("20 valid players → 4 teams of 5 + 0 reserve", () => {
    const result = splitTeams(makePlayers(20));
    expect(result.teams).toHaveLength(4);
    expect(result.waitingList).toHaveLength(0);
    for (const team of result.teams) {
      expect(team.slots.filter((s) => s.player).length).toBe(5);
    }
  });

  it("4 valid players → no teams, all 4 in waiting list", () => {
    const result = splitTeams(makePlayers(4));
    expect(result.teams).toHaveLength(0);
    expect(result.waitingList).toHaveLength(4);
  });

  it("0 players → no teams, no waiting list", () => {
    const result = splitTeams([]);
    expect(result.teams).toHaveLength(0);
    expect(result.waitingList).toHaveLength(0);
  });

  it("47 players → 9 teams of 5 + 2 reserve (large mabar regression)", () => {
    const result = splitTeams(makePlayers(47));
    expect(result.teams).toHaveLength(9);
    expect(result.waitingList).toHaveLength(2);
    for (const team of result.teams) {
      expect(team.slots.filter((s) => s.player).length).toBe(5);
    }
  });

  it("30 players → 6 teams of 5 + 0 reserve (Tuesday internal mabar)", () => {
    // Explicit pre-event regression for the planned Tuesday count.
    const result = splitTeams(makePlayers(30));
    expect(result.teams).toHaveLength(6);
    expect(result.waitingList).toHaveLength(0);
    for (const team of result.teams) {
      expect(team.slots.filter((s) => s.player).length).toBe(5);
    }
  });

  it("32 players → 6 teams of 5 + 2 reserve (Tuesday +2 walk-ins)", () => {
    // 30 with 2 late joiners — still exactly 6 teams of 5; the 2
    // walk-ins land in waiting list / Cadangan.
    const result = splitTeams(makePlayers(32));
    expect(result.teams).toHaveLength(6);
    expect(result.waitingList).toHaveLength(2);
    for (const team of result.teams) {
      expect(team.slots.filter((s) => s.player).length).toBe(5);
    }
  });

  it("no player is duplicated across teams or into waiting list", () => {
    const players = makePlayers(23);
    const result = splitTeams(players);
    const ids = new Set<string>();
    for (const team of result.teams) {
      for (const slot of team.slots) {
        if (slot.player) {
          expect(ids.has(slot.player.id)).toBe(false);
          ids.add(slot.player.id);
        }
      }
    }
    for (const w of result.waitingList) {
      expect(ids.has(w.id)).toBe(false);
      ids.add(w.id);
    }
    expect(ids.size).toBe(23);
  });

  it("Cadangan-status players are admitted last (admin guard, not splitter, blocks <5 active)", () => {
    // 4 Ready + 1 Cadangan = 5 valid total. The splitter is permissive
    // and will fill all 5 slots. The admin's "Minimal 5 player non-
    // Cadangan" guard is what actually prevents this split in
    // practice — see admin.tsx handleSplit.
    const players = [
      p({ status: "Ready" }),
      p({ status: "Ready" }),
      p({ status: "Ready" }),
      p({ status: "Ready" }),
      p({ status: "Cadangan" }),
    ];
    const result = splitTeams(players);
    expect(result.teams).toHaveLength(1);
    expect(result.waitingList).toHaveLength(0);
  });

  it("invalid (is_valid=false) players are excluded from team count", () => {
    // 5 valid + 1 invalid → 1 team of 5; the invalid one is not in
    // teams or waiting list.
    const players = [...makePlayers(5), p({ is_valid: false })];
    const result = splitTeams(players);
    expect(result.teams).toHaveLength(1);
    expect(result.waitingList).toHaveLength(0);
  });
});

describe("splitTeamsIncremental — fill incomplete teams", () => {
  const memberIds = (result: ReturnType<typeof splitTeamsIncremental>) =>
    result.teams.map((team) => team.slots.flatMap((slot) => slot.player?.id ?? []));

  it("fills ten 4/5 teams with ten eligible unassigned players deterministically", () => {
    const assigned = Array.from({ length: 10 }, (_, teamIndex) =>
      makePlayers(4).map((player, roleIndex) => ({
        ...player,
        team_name: `Team ${teamIndex + 1}`,
        assigned_role: CORE_ROLES[roleIndex],
      })),
    ).flat();
    const players = [...assigned, ...makePlayers(10)];

    const first = splitTeamsIncremental(players);
    const second = splitTeamsIncremental(players);
    const ids = memberIds(first).flat();

    expect(first.teams).toHaveLength(10);
    expect(first.teams.every((team) => team.slots.every((slot) => slot.player))).toBe(true);
    expect(first.waitingList).toHaveLength(0);
    expect(new Set(ids).size).toBe(50);
    expect(memberIds(second)).toEqual(memberIds(first));

    const appliedTeamByPlayer = new Map<string, string>();
    first.teams.forEach((team) => {
      const name = team.slots.find((slot) => slot.player?.team_name)?.player?.team_name ?? "";
      team.slots.forEach((slot) => {
        if (slot.player) appliedTeamByPlayer.set(slot.player.id, name);
      });
    });
    const reapplied = splitTeamsIncremental(
      players.map((player) => ({
        ...player,
        team_name: appliedTeamByPlayer.get(player.id) ?? player.team_name,
      })),
    );
    expect(memberIds(reapplied)).toEqual(memberIds(first));
  });

  it("completes an existing pre-made team with its matching registered member", () => {
    const existing = makePlayers(4).map((player, roleIndex) => ({
      ...player,
      team_name: "Locked Squad",
      registered_team_name: "Locked Squad",
      assigned_role: CORE_ROLES[roleIndex],
    }));
    const missingMember = {
      ...makePlayers(1)[0],
      registered_team_name: "Locked Squad",
    };

    const result = splitTeamsIncremental([...existing, missingMember]);

    expect(result.teams).toHaveLength(1);
    expect(result.teams[0].slots.filter((slot) => slot.player)).toHaveLength(5);
    expect(memberIds(result)[0]).toContain(missingMember.id);
    expect(result.waitingList).toHaveLength(0);
  });
});
