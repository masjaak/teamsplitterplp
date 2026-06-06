import { describe, it, expect } from "vitest";
import { getEmptySlotLabel } from "./bracket-slot-label";

// ---------------------------------------------------------------------------
// State machine: empty bracket-slot label
// ---------------------------------------------------------------------------
//
// When a bracket-board slot has no team assigned, what placeholder do
// we show? Three distinct cases — one label each:
//
//   has feeder match (winner of upstream match feeds in)
//     → "Pemenang Match <N>"
//
//   round 1 (no upstream — admin just hasn't assigned the team yet)
//     → "TBD"            (admin perspective: needs to be filled)
//
//   non-R1 with no feeder (corrupt / legacy data — defensive fallback)
//     → "Menunggu pemenang"
//
// Rationale: the OLD code labelled every empty slot "Menunggu pemenang",
// which made R1 slots in a Draft bracket look like they were waiting on
// a phantom upstream match — confusing for both admin and public.
// "TBD" reads as "to be assigned" and matches the dropdown state in the
// admin AssignmentPanel.

describe("getEmptySlotLabel", () => {
  it("returns 'Pemenang Match N' when a feeder match exists", () => {
    expect(getEmptySlotLabel({ round: 2, feederMatchNumber: 3 })).toBe(
      "Pemenang Match 3",
    );
  });

  it("uses the feeder match number even in round 1 (extreme edge — DE play-in style)", () => {
    // Defensive: if upstream ever hands a feeder for an R1 slot
    // (double-elim play-in could in theory), trust the feeder data.
    expect(getEmptySlotLabel({ round: 1, feederMatchNumber: 7 })).toBe(
      "Pemenang Match 7",
    );
  });

  it("returns 'TBD' for round 1 with no feeder (Phase 8.1 Draft slot)", () => {
    expect(getEmptySlotLabel({ round: 1, feederMatchNumber: undefined })).toBe(
      "TBD",
    );
  });

  it("returns 'Menunggu pemenang' for non-R1 with no feeder (defensive fallback)", () => {
    expect(getEmptySlotLabel({ round: 2, feederMatchNumber: undefined })).toBe(
      "Menunggu pemenang",
    );
    expect(getEmptySlotLabel({ round: 5, feederMatchNumber: undefined })).toBe(
      "Menunggu pemenang",
    );
  });

  it("treats round 0 / negative as defensive fallback (corrupt data)", () => {
    expect(getEmptySlotLabel({ round: 0, feederMatchNumber: undefined })).toBe(
      "Menunggu pemenang",
    );
    expect(getEmptySlotLabel({ round: -1, feederMatchNumber: undefined })).toBe(
      "Menunggu pemenang",
    );
  });

  it("treats undefined round as defensive fallback (corrupt data)", () => {
    expect(
      getEmptySlotLabel({
        round: undefined as unknown as number,
        feederMatchNumber: undefined,
      }),
    ).toBe("Menunggu pemenang");
  });
});
