import { describe, it, expect } from "vitest";
import {
  deriveRosterLockState,
  checkRosterOperation,
  rosterLockTone,
} from "./roster-lock-state";

describe("deriveRosterLockState", () => {
  describe("open kind", () => {
    it("Room=Open + no bracket → open", () => {
      const s = deriveRosterLockState({ roomStatus: "Open" });
      expect(s.kind).toBe("open");
      expect(s.canRegister).toBe(true);
      expect(s.canSplit).toBe(true);
      expect(s.canReset).toBe(true);
      expect(s.canEdit).toBe(true);
      expect(s.canSubstitute).toBe(true);
    });

    it("Room=Open + draft bracket → still open", () => {
      const s = deriveRosterLockState({
        roomStatus: "Open",
        bracketStatus: "draft",
      });
      expect(s.kind).toBe("open");
    });

    it("Room=Open + null bracketStatus → open", () => {
      const s = deriveRosterLockState({
        roomStatus: "Open",
        bracketStatus: null,
      });
      expect(s.kind).toBe("open");
    });
  });

  describe("locked kind", () => {
    it("Room=Closed + no bracket → locked", () => {
      const s = deriveRosterLockState({ roomStatus: "Closed" });
      expect(s.kind).toBe("locked");
      expect(s.canRegister).toBe(false);
      expect(s.canSplit).toBe(true);
      expect(s.canReset).toBe(true);
    });

    it("Room=Closed + draft bracket → locked (admin still building)", () => {
      const s = deriveRosterLockState({
        roomStatus: "Closed",
        bracketStatus: "draft",
      });
      expect(s.kind).toBe("locked");
      expect(s.canSplit).toBe(true);
    });
  });

  describe("active kind", () => {
    it("Room=Closed + active bracket → active (no split/reset)", () => {
      const s = deriveRosterLockState({
        roomStatus: "Closed",
        bracketStatus: "active",
      });
      expect(s.kind).toBe("active");
      expect(s.canRegister).toBe(false);
      expect(s.canSplit).toBe(false);
      expect(s.canReset).toBe(false);
      expect(s.canEdit).toBe(true); // light metadata edits OK
      expect(s.canSubstitute).toBe(true);
    });

    it("Room=Open but bracket=active is unusual but locks correctly", () => {
      // Edge: admin started tournament but didn't close room. Treat
      // as active for safety.
      const s = deriveRosterLockState({
        roomStatus: "Open",
        bracketStatus: "active",
      });
      expect(s.kind).toBe("active");
    });
  });

  describe("sealed kind", () => {
    it("Room=Archived + no bracket → sealed", () => {
      const s = deriveRosterLockState({ roomStatus: "Archived" });
      expect(s.kind).toBe("sealed");
      expect(s.canRegister).toBe(false);
      expect(s.canSplit).toBe(false);
      expect(s.canReset).toBe(false);
      expect(s.canEdit).toBe(false);
      expect(s.canSubstitute).toBe(false);
    });

    it("Bracket=finished → sealed regardless of room status", () => {
      const s = deriveRosterLockState({
        roomStatus: "Closed",
        bracketStatus: "finished",
      });
      expect(s.kind).toBe("sealed");
    });

    it("Bracket=Finished (capitalized — Convex form) → sealed", () => {
      const s = deriveRosterLockState({
        roomStatus: "Closed",
        bracketStatus: "Finished",
      });
      expect(s.kind).toBe("sealed");
    });

    it("Room=Archived + bracket=active → sealed (archived wins)", () => {
      const s = deriveRosterLockState({
        roomStatus: "Archived",
        bracketStatus: "active",
      });
      expect(s.kind).toBe("sealed");
    });

    it("Unknown room status → defensive sealed", () => {
      const s = deriveRosterLockState({ roomStatus: "WeirdValue" });
      expect(s.kind).toBe("sealed");
      expect(s.reason).toContain("WeirdValue");
    });
  });
});

describe("checkRosterOperation", () => {
  it("returns null when operation is allowed", () => {
    const s = deriveRosterLockState({ roomStatus: "Open" });
    expect(checkRosterOperation(s, "register")).toBeNull();
    expect(checkRosterOperation(s, "split")).toBeNull();
    expect(checkRosterOperation(s, "reset")).toBeNull();
  });

  it("returns rejection reason when operation is blocked", () => {
    const s = deriveRosterLockState({
      roomStatus: "Closed",
      bracketStatus: "active",
    });
    expect(checkRosterOperation(s, "register")).toContain("tidak diizinkan");
    expect(checkRosterOperation(s, "split")).toContain("tidak diizinkan");
    expect(checkRosterOperation(s, "reset")).toContain("tidak diizinkan");
    expect(checkRosterOperation(s, "edit")).toBeNull(); // edit allowed in active
    expect(checkRosterOperation(s, "substitute")).toBeNull();
  });

  it("includes state.reason in the rejection message", () => {
    const s = deriveRosterLockState({ roomStatus: "Archived" });
    const msg = checkRosterOperation(s, "split");
    expect(msg).toContain("di-arsip");
  });
});

describe("rosterLockTone", () => {
  const cases: Array<{
    input: Parameters<typeof deriveRosterLockState>[0];
    expected: "open" | "neutral" | "warn" | "frozen";
  }> = [
    { input: { roomStatus: "Open" }, expected: "open" },
    { input: { roomStatus: "Closed" }, expected: "neutral" },
    {
      input: { roomStatus: "Closed", bracketStatus: "active" },
      expected: "warn",
    },
    {
      input: { roomStatus: "Closed", bracketStatus: "finished" },
      expected: "frozen",
    },
    { input: { roomStatus: "Archived" }, expected: "frozen" },
  ];
  for (const c of cases) {
    it(`maps ${JSON.stringify(c.input)} → ${c.expected}`, () => {
      const s = deriveRosterLockState(c.input);
      expect(rosterLockTone(s)).toBe(c.expected);
    });
  }
});
