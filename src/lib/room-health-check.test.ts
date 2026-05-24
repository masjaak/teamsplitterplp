import { describe, expect, it } from "vitest";
import { getRoomHealthCheck } from "./room-health-check";
import type { Player } from "./players";
import type { BracketMatchRow } from "./brackets";

// Pure pre-mabar room sanity checker. Aggregates a small set of
// invariant probes the admin can eyeball before sharing the room
// link. Does NOT mutate, deploy, or auto-fix anything — just reports.
//
// Severity ladder:
//   ok      — no observable problem
//   warning — data smells (stale ref, undersize team, dup nickname,
//              over-capacity) — admin should look but mabar can run
//   error   — hard invariant violation (>5 active per team) — fix
//              before the mabar starts
//
// `overall` = max severity across all checks.

function p(over: Partial<Player> = {}): Player {
  const base: Player = {
    id: `p-${Math.random()}`,
    name: "X",
    nickname: "X",
    main_role: "Roamer",
    secondary_role: null,
    rank: "Mythic",
    status: "Ready",
    is_valid: true,
    created_at: "",
    updated_at: "",
    team_name: "",
    assigned_role: "",
  };
  return { ...base, ...over };
}

function makeMatch(over: Partial<BracketMatchRow> = {}): BracketMatchRow {
  return {
    _id: `m-${Math.random()}`,
    bracketId: "b1",
    roomCode: "ABCD",
    round: 1,
    matchNumber: 1,
    teamAName: undefined,
    teamBName: undefined,
    status: "Upcoming",
    createdAt: 0,
    updatedAt: 0,
    ...over,
  };
}

const ROOM = {
  _id: "r1",
  status: "Open" as const,
  maxPlayers: 50,
};

function fiveActive(team: string): Player[] {
  return Array.from({ length: 5 }, (_, i) =>
    p({ id: `${team}-${i}`, nickname: `${team}-${i}`, team_name: team }),
  );
}

describe("getRoomHealthCheck", () => {
  it("healthy room with no players → overall=ok", () => {
    const out = getRoomHealthCheck({
      room: ROOM,
      players: [],
      matches: [],
    });
    expect(out.overall).toBe("ok");
    expect(out.checks.every((c) => c.severity === "ok")).toBe(true);
  });

  it("healthy room with two full teams → overall=ok", () => {
    const out = getRoomHealthCheck({
      room: ROOM,
      players: [...fiveActive("RM"), ...fiveActive("PSG")],
      matches: [
        makeMatch({ teamAName: "RM", teamBName: "PSG" }),
      ],
    });
    expect(out.overall).toBe("ok");
  });

  it("team with 6 active players → error (team-overflow)", () => {
    const players = [
      ...fiveActive("RM"),
      p({ id: "rm-extra", nickname: "extra", team_name: "RM" }),
    ];
    const out = getRoomHealthCheck({
      room: ROOM,
      players,
      matches: [],
    });
    expect(out.overall).toBe("error");
    const overflow = out.checks.find((c) => c.id === "team-overflow");
    expect(overflow?.severity).toBe("error");
    expect(overflow?.details?.some((d) => d.includes("RM"))).toBe(true);
  });

  it("team scheduled in a match but only has 4 active → warning (team-undersized)", () => {
    const rm = fiveActive("RM");
    rm[0] = { ...rm[0], status: "Batal" }; // one Batal'd
    const out = getRoomHealthCheck({
      room: ROOM,
      players: [...rm, ...fiveActive("PSG")],
      matches: [makeMatch({ teamAName: "RM", teamBName: "PSG" })],
    });
    const undersized = out.checks.find((c) => c.id === "team-undersized");
    expect(undersized?.severity).toBe("warning");
    expect(undersized?.details?.some((d) => d.includes("RM"))).toBe(true);
    expect(out.overall).toBe("warning");
  });

  it("team NOT scheduled with <5 active → no team-undersized warning", () => {
    // Cadangan-style team with 3 players that hasn't been bracketed
    // yet shouldn't be flagged as undersize.
    const out = getRoomHealthCheck({
      room: ROOM,
      players: [
        p({ id: "1", nickname: "a", team_name: "RM" }),
        p({ id: "2", nickname: "b", team_name: "RM" }),
        p({ id: "3", nickname: "c", team_name: "RM" }),
      ],
      matches: [],
    });
    const undersized = out.checks.find((c) => c.id === "team-undersized");
    expect(undersized?.severity).toBe("ok");
  });

  it("duplicate normalized nicknames → warning", () => {
    const out = getRoomHealthCheck({
      room: ROOM,
      players: [
        p({ id: "1", nickname: "Lancelot" }),
        p({ id: "2", nickname: "  lancelot " }), // case + whitespace
      ],
      matches: [],
    });
    const dup = out.checks.find((c) => c.id === "duplicate-nicknames");
    expect(dup?.severity).toBe("warning");
    expect(dup?.details?.some((d) => d.toLowerCase().includes("lancelot"))).toBe(
      true,
    );
    expect(out.overall).toBe("warning");
  });

  it("invalid players don't count toward duplicate detection", () => {
    // A soft-deleted (is_valid=false) entry with the same nickname
    // shouldn't trigger a duplicate warning against the live one.
    const out = getRoomHealthCheck({
      room: ROOM,
      players: [
        p({ id: "1", nickname: "Lancelot" }),
        p({ id: "2", nickname: "Lancelot", is_valid: false }),
      ],
      matches: [],
    });
    const dup = out.checks.find((c) => c.id === "duplicate-nicknames");
    expect(dup?.severity).toBe("ok");
  });

  it("MVP references a player that no longer exists → warning (mvp-stale)", () => {
    const out = getRoomHealthCheck({
      room: ROOM,
      players: [...fiveActive("RM"), ...fiveActive("PSG")],
      matches: [
        makeMatch({
          teamAName: "RM",
          teamBName: "PSG",
          mvpPlayerId: "ghost-id",
        }),
      ],
    });
    const stale = out.checks.find((c) => c.id === "mvp-stale");
    expect(stale?.severity).toBe("warning");
    expect(out.overall).toBe("warning");
  });

  it("MVP belongs to a team NOT in this match → warning (mvp-stale)", () => {
    const out = getRoomHealthCheck({
      room: ROOM,
      players: [
        ...fiveActive("RM"),
        ...fiveActive("PSG"),
        p({ id: "outsider", team_name: "BVB" }),
      ],
      matches: [
        makeMatch({
          teamAName: "RM",
          teamBName: "PSG",
          mvpPlayerId: "outsider",
        }),
      ],
    });
    const stale = out.checks.find((c) => c.id === "mvp-stale");
    expect(stale?.severity).toBe("warning");
  });

  it("valid MVP on either team → ok (mvp-stale=ok)", () => {
    const rm = fiveActive("RM");
    const out = getRoomHealthCheck({
      room: ROOM,
      players: [...rm, ...fiveActive("PSG")],
      matches: [
        makeMatch({
          teamAName: "RM",
          teamBName: "PSG",
          mvpPlayerId: rm[2].id,
        }),
      ],
    });
    const stale = out.checks.find((c) => c.id === "mvp-stale");
    expect(stale?.severity).toBe("ok");
  });

  it("validPlayerCount > maxPlayers → warning (over-capacity)", () => {
    const out = getRoomHealthCheck({
      room: { ...ROOM, maxPlayers: 6 },
      // 7 valid players in a 6-cap room (legacy data leak)
      players: Array.from({ length: 7 }, (_, i) =>
        p({ id: `p${i}`, nickname: `p${i}` }),
      ),
      matches: [],
    });
    const cap = out.checks.find((c) => c.id === "over-capacity");
    expect(cap?.severity).toBe("warning");
    expect(out.overall).toBe("warning");
  });

  it("validPlayerCount == maxPlayers → ok (over-capacity=ok)", () => {
    const out = getRoomHealthCheck({
      room: { ...ROOM, maxPlayers: 5 },
      players: Array.from({ length: 5 }, (_, i) =>
        p({ id: `p${i}`, nickname: `p${i}` }),
      ),
      matches: [],
    });
    const cap = out.checks.find((c) => c.id === "over-capacity");
    expect(cap?.severity).toBe("ok");
  });

  it("Batal/No-show with team_name still set → warning (excluded-with-team)", () => {
    // Splitter cleared team_name on regenerate, but a player flipped to
    // Batal AFTER split kept team_name. Render-time clamp hides them
    // but the data smells; flag for admin awareness.
    const out = getRoomHealthCheck({
      room: ROOM,
      players: [
        ...fiveActive("RM"),
        p({
          id: "ghost",
          nickname: "ghost",
          team_name: "RM",
          status: "Batal",
        }),
      ],
      matches: [],
    });
    const excluded = out.checks.find((c) => c.id === "excluded-with-team");
    expect(excluded?.severity).toBe("warning");
    // Should NOT also count toward team-overflow (Batal isn't active).
    const overflow = out.checks.find((c) => c.id === "team-overflow");
    expect(overflow?.severity).toBe("ok");
  });

  it("multiple errors + warnings → overall=error (max severity wins)", () => {
    const players = [
      // 6 active in RM (error)
      ...fiveActive("RM"),
      p({ id: "extra", nickname: "extra", team_name: "RM" }),
      // duplicate nickname pair (warning)
      p({ id: "d1", nickname: "Yu" }),
      p({ id: "d2", nickname: "yu" }),
    ];
    const out = getRoomHealthCheck({
      room: ROOM,
      players,
      matches: [],
    });
    expect(out.overall).toBe("error");
    expect(out.checks.find((c) => c.id === "team-overflow")?.severity).toBe(
      "error",
    );
    expect(
      out.checks.find((c) => c.id === "duplicate-nicknames")?.severity,
    ).toBe("warning");
  });

  it("checks list is stable across calls (deterministic order, all ids present)", () => {
    const out = getRoomHealthCheck({
      room: ROOM,
      players: [],
      matches: [],
    });
    const ids = out.checks.map((c) => c.id);
    expect(ids).toEqual([
      "team-overflow",
      "team-undersized",
      "duplicate-nicknames",
      "mvp-stale",
      "over-capacity",
      "excluded-with-team",
    ]);
  });
});
