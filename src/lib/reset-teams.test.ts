import { describe, expect, it, vi } from "vitest";
import { resetTeamsForRoom } from "./reset-teams";
import { createTestSuperadmin } from "./test_admin_helpers";

describe("resetTeamsForRoom — state-machine contract", () => {
  // States:    TeamsAssigned, Empty
  // Event:     Admin clicks "Reset Teams"
  // Effects:   (a) clear player.teamName for every player in the room
  //            (b) reset bracket (delete matches + scores)
  // Guard:     roomCode is non-empty
  //
  // The bug we're fixing: previous handleReset only ran (a), so the
  // bracket kept stale teamAName/teamBName from the prior bracket and
  // the public room kept showing the same 4 team names every time the
  // admin re-ran Split Team.

  it("clears player team assignments AND resets bracket in one call", async () => {
    const clearAssignments = vi.fn().mockResolvedValue(undefined);
    const resetBracket = vi.fn().mockResolvedValue(undefined);

    await resetTeamsForRoom("ABC123", { clearAssignments, resetBracket });

    expect(clearAssignments).toHaveBeenCalledTimes(1);
    expect(clearAssignments).toHaveBeenCalledWith("ABC123");
    expect(resetBracket).toHaveBeenCalledTimes(1);
    expect(resetBracket).toHaveBeenCalledWith("ABC123");
  });

  it("rejects empty roomCode (invalid transition)", async () => {
    const clearAssignments = vi.fn();
    const resetBracket = vi.fn();
    await expect(
      resetTeamsForRoom("", { clearAssignments, resetBracket }),
    ).rejects.toThrow();
    await expect(
      resetTeamsForRoom("   ", { clearAssignments, resetBracket }),
    ).rejects.toThrow();
    expect(clearAssignments).not.toHaveBeenCalled();
    expect(resetBracket).not.toHaveBeenCalled();
  });

  it("propagates errors from clearAssignments", async () => {
    const clearAssignments = vi
      .fn()
      .mockRejectedValue(new Error("clear failed"));
    const resetBracket = vi.fn().mockResolvedValue(undefined);
    await expect(
      resetTeamsForRoom("R", { clearAssignments, resetBracket }),
    ).rejects.toThrow("clear failed");
  });

  it("propagates errors from resetBracket", async () => {
    const clearAssignments = vi.fn().mockResolvedValue(undefined);
    const resetBracket = vi
      .fn()
      .mockRejectedValue(new Error("bracket failed"));
    await expect(
      resetTeamsForRoom("R", { clearAssignments, resetBracket }),
    ).rejects.toThrow("bracket failed");
  });

  it("runs both side effects in parallel (regression: don't serialize)", async () => {
    // If they were serialized, total time would be >= 2 * delay.
    // Running them in parallel keeps Reset snappy on the admin button.
    const delay = 50;
    const clearAssignments = vi.fn(
      () => new Promise<void>((r) => setTimeout(r, delay)),
    );
    const resetBracket = vi.fn(
      () => new Promise<void>((r) => setTimeout(r, delay)),
    );
    const start = Date.now();
    await resetTeamsForRoom("R", { clearAssignments, resetBracket });
    const elapsed = Date.now() - start;
    // Allow a generous margin for CI flake.
    expect(elapsed).toBeLessThan(delay * 2 - 5);
  });
});
