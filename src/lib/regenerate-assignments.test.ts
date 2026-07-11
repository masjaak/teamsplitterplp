import { describe, expect, it, vi } from "vitest";
import { regenerateTeamAssignments } from "./regenerate-assignments";

// State machine for "regenerate team assignments" — admin clicks Split
// Team or Acak Ulang.
//
//   States:    StaleAssignments  (some players still tagged with the
//                                 PREVIOUS split's team)
//              FreshAssignments  (each player either has the team for
//                                 the current split, or no team at all)
//
//   Event:     Regenerate(roomCode, newAssignments)
//
//   Transitions:
//     StaleAssignments --Regenerate--> FreshAssignments
//     FreshAssignments --Regenerate--> FreshAssignments (idempotent)
//
//   Side effects (must run in order):
//     1. clearAssignments(roomCode)
//          Wipes teamName + assignedRole on every player in the room.
//          Without this, players from the previous split who didn't
//          make the new active roster KEEP their old teamName, which
//          makes the public roster show 6+ players in some teams.
//     2. assignAssignments(roomCode, newAssignments)
//          Writes the new assignments. If `newAssignments` is empty
//          (rare — only when split produced 0 teams), no writes are
//          needed; the clear in step 1 leaves everyone unassigned.
//
//   Guards:
//     - roomCode must be non-empty after trim.

describe("regenerateTeamAssignments — stale-team-name regression", () => {
  it("clears assignments BEFORE assigning new ones (order matters)", async () => {
    const calls: string[] = [];
    const clearAssignments = vi.fn(async (rc: string) => {
      calls.push(`clear:${rc}`);
    });
    const assignAssignments = vi.fn(async (rc: string) => {
      calls.push(`assign:${rc}`);
    });
    await regenerateTeamAssignments(
      "ABC",
      [{ playerId: "p1", teamName: "RM", assignedRole: "Midlaner" }],
      { clearAssignments, assignAssignments },
    );
    expect(calls).toEqual(["clear:ABC", "assign:ABC"]);
  });

  it("calls assignAssignments with the new assignments verbatim", async () => {
    const clearAssignments = vi.fn().mockResolvedValue(undefined);
    const assignAssignments = vi.fn().mockResolvedValue(undefined);
    const assignments = [
      { playerId: "p1", teamName: "RM", assignedRole: "Midlaner" },
      { playerId: "p2", teamName: "RM", assignedRole: "Jungler" },
    ];
    await regenerateTeamAssignments("R", assignments, {
      clearAssignments,
      assignAssignments,
    });
    expect(assignAssignments).toHaveBeenCalledWith("R", assignments);
  });

  it("still clears even when no new assignments (split produced 0 teams)", async () => {
    const clearAssignments = vi.fn().mockResolvedValue(undefined);
    const assignAssignments = vi.fn().mockResolvedValue(undefined);
    await regenerateTeamAssignments("R", [], {
      clearAssignments,
      assignAssignments,
    });
    expect(clearAssignments).toHaveBeenCalledTimes(1);
    // No-op assign skipped to save a roundtrip.
    expect(assignAssignments).not.toHaveBeenCalled();
  });

  it("rejects empty roomCode (invalid transition)", async () => {
    const clearAssignments = vi.fn();
    const assignAssignments = vi.fn();
    await expect(
      regenerateTeamAssignments("", [], { clearAssignments, assignAssignments }),
    ).rejects.toThrow();
    await expect(
      regenerateTeamAssignments("   ", [], {
        clearAssignments,
        assignAssignments,
      }),
    ).rejects.toThrow();
    expect(clearAssignments).not.toHaveBeenCalled();
    expect(assignAssignments).not.toHaveBeenCalled();
  });

  it("propagates errors from clearAssignments", async () => {
    const clearAssignments = vi
      .fn()
      .mockRejectedValue(new Error("clear failed"));
    const assignAssignments = vi.fn();
    await expect(
      regenerateTeamAssignments("R", [], {
        clearAssignments,
        assignAssignments,
      }),
    ).rejects.toThrow("clear failed");
    // Don't try to assign if clear failed — leaves DB in a known-clean
    // state instead of half-cleared / half-assigned.
    expect(assignAssignments).not.toHaveBeenCalled();
  });

  it("propagates errors from assignAssignments", async () => {
    const clearAssignments = vi.fn().mockResolvedValue(undefined);
    const assignAssignments = vi
      .fn()
      .mockRejectedValue(new Error("assign failed"));
    await expect(
      regenerateTeamAssignments(
        "R",
        [{ playerId: "p1", teamName: "RM" }],
        { clearAssignments, assignAssignments },
      ),
    ).rejects.toThrow("assign failed");
  });
});
