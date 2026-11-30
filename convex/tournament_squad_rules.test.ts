import { describe, expect, it } from "vitest";
import {
  nextSquadStatus,
  normalizeSquadName,
  validateSquadRoster,
  DEFAULT_SQUAD_RULES,
  effectiveInviteStatus,
  nextInviteStatus,
  squadReadiness,
} from "./tournament_squad_rules";

describe("squad status machine", () => {
  // Review actions are available before fixtures; the handler guards tournament/roster locks.
  it.each([
    ["draft", "approve", "approved"],
    ["draft", "reject", "rejected"],
    ["draft", "hold", "held"],
    ["pending", "hold", "held"],
    ["approved", "hold", "held"],
    ["held", "resume", "draft"],
    ["held", "approve", "approved"],
    ["held", "reject", "rejected"],
    ["held", "withdraw", "withdrawn"],
    ["pending", "finalize", "pending"],
  ] as const)("review: %s + %s -> %s", (from, event, to) => {
    expect(nextSquadStatus(from, event)).toBe(to);
  });
  it.each([
    ["pending", "approve", "approved"],
    ["pending", "reject", "rejected"],
    ["pending", "edit", "pending"],
    ["pending", "withdraw", "withdrawn"],
    ["approved", "edit", "pending"],
    ["approved", "dispute", "pending"],
    ["approved", "withdraw", "withdrawn"],
    ["approved", "reject", "rejected"],
    ["rejected", "edit", "pending"],
  ] as const)("%s + %s -> %s", (from, event, to) => {
    expect(nextSquadStatus(from, event)).toBe(to);
  });

  it.each([
    ["approved", "approve"],
    ["rejected", "approve"],
    ["withdrawn", "edit"],
    ["withdrawn", "approve"],
    ["rejected", "withdraw"],
  ] as const)("rejects %s + %s", (from, event) => {
    expect(() => nextSquadStatus(from, event)).toThrow();
  });
});

describe("squad name", () => {
  it("collapses whitespace and derives a case-insensitive key", () => {
    expect(normalizeSquadName("  Team   Kopi  ")).toEqual({ name: "Team Kopi", key: "team kopi" });
  });
  it.each(["", "a", "x".repeat(33), "<script>", "Tim\u0000"])("rejects %j", (value) => {
    expect(() => normalizeSquadName(value)).toThrow();
  });
});

describe("squad roster", () => {
  const ids = ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"];
  it("accepts 5 players and up to 2 substitutes", () => {
    expect(() =>
      validateSquadRoster(ids.slice(0, 5), ids.slice(5, 7), DEFAULT_SQUAD_RULES),
    ).not.toThrow();
    expect(() => validateSquadRoster(ids.slice(0, 5), [], DEFAULT_SQUAD_RULES)).not.toThrow();
  });
  it("rejects wrong active count, too many subs and duplicates", () => {
    expect(() => validateSquadRoster(ids.slice(0, 4), [], DEFAULT_SQUAD_RULES)).toThrow(/5 pemain/);
    expect(() =>
      validateSquadRoster(ids.slice(0, 5), ids.slice(5, 8), DEFAULT_SQUAD_RULES),
    ).toThrow(/cadangan/);
    expect(() =>
      validateSquadRoster(["p1", "p1", "p2", "p3", "p4"], [], DEFAULT_SQUAD_RULES),
    ).toThrow(/dua kali/);
    expect(() => validateSquadRoster(ids.slice(0, 5), ["p1"], DEFAULT_SQUAD_RULES)).toThrow(
      /dua kali/,
    );
  });
  it("honours configured rules", () => {
    expect(() =>
      validateSquadRoster(ids.slice(0, 3), [], { activePlayers: 3, maxSubstitutes: 0 }),
    ).not.toThrow();
    expect(() =>
      validateSquadRoster(ids.slice(0, 3), ["p4"], { activePlayers: 3, maxSubstitutes: 0 }),
    ).toThrow();
  });
});

describe("squad invitation lifecycle (draft)", () => {
  it("counts eight accepted current invitations despite a revoked history entry", () => {
    const ids = Array.from({ length: 8 }, (_, i) => String(i));
    const invitations = ids.map((profileId, i) => ({ profileId, role: i < 5 ? "player" : "substitute", status: "accepted", expiresAt: 999 }));
    expect(squadReadiness({ playerProfileIds: ids.slice(0, 5), substituteProfileIds: ids.slice(5) }, [{ ...invitations[0], status: "revoked" }, ...invitations] as never, 0)).toMatchObject({ accepted: 8, total: 8, ready: true });
  });
  it.each([
    ["draft", "finalize", "pending"],
    ["draft", "edit", "draft"],
    ["draft", "invite", "draft"],
    ["draft", "withdraw", "withdrawn"],
    ["pending", "invite", "draft"],
    ["approved", "invite", "draft"],
    ["rejected", "invite", "draft"],
  ] as const)("%s + %s -> %s", (from, event, to) => {
    expect(nextSquadStatus(from, event)).toBe(to);
  });
  it.each([["withdrawn", "invite"]] as const)("rejects %s + %s", (from, event) => {
    expect(() => nextSquadStatus(from, event)).toThrow();
  });
});

describe("invitation state machine", () => {
  it.each([
    ["pending", "accept", "accepted"],
    ["pending", "reject", "rejected"],
    ["pending", "revoke", "revoked"],
    ["accepted", "accept", "accepted"],
    ["accepted", "reject", "rejected"],
    ["accepted", "revoke", "revoked"],
    ["rejected", "reject", "rejected"],
    ["rejected", "revoke", "revoked"],
  ] as const)("%s + %s -> %s", (from, event, to) => {
    expect(nextInviteStatus(from, event)).toBe(to);
  });
  it.each([
    ["rejected", "accept"],
    ["revoked", "accept"],
    ["revoked", "reject"],
    ["expired", "accept"],
  ] as const)("rejects %s + %s", (from, event) => {
    expect(() => nextInviteStatus(from, event)).toThrow();
  });

  const invite = (status: string, expiresAt = 100) => ({ status, expiresAt }) as never;
  it("derives expired only for pending invitations past the deadline", () => {
    expect(effectiveInviteStatus(invite("pending"), 101)).toBe("expired");
    expect(effectiveInviteStatus(invite("pending"), 100)).toBe("pending");
    expect(effectiveInviteStatus(invite("accepted"), 999)).toBe("accepted");
  });

  it("is ready only when every roster member accepted in their current role", () => {
    const roster = { playerProfileIds: ["a", "b"], substituteProfileIds: ["c"] };
    const inv = (profileId: string, role: string, status: string) => ({
      profileId,
      role,
      status,
      expiresAt: 1e15,
    });
    const all = [
      inv("a", "player", "accepted"),
      inv("b", "player", "accepted"),
      inv("c", "substitute", "accepted"),
    ];
    expect(squadReadiness(roster as never, all as never, 0).ready).toBe(true);
    expect(
      squadReadiness(
        roster as never,
        [...all.slice(0, 2), inv("c", "player", "accepted")] as never,
        0,
      ).ready,
    ).toBe(false);
    expect(
      squadReadiness(roster as never, [all[0], inv("b", "player", "pending"), all[2]] as never, 0),
    ).toMatchObject({ ready: false, pending: 1 });
    expect(
      squadReadiness(roster as never, [all[0], inv("b", "player", "rejected"), all[2]] as never, 0),
    ).toMatchObject({ ready: false, rejected: 1 });
  });
});
