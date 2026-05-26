import { describe, expect, it } from "vitest";
import { canConfirmRoomDelete } from "./room-delete-confirm";

// Pure typed-confirmation gate for the destructive "Hapus Room +
// semua data" admin action. Admin must type the exact roomCode
// before the destructive button enables.
//
// Rules:
//   - exact match (case-sensitive — roomCode is stored
//     case-sensitively in Convex; mistyping case is a real signal
//     the admin isn't sure)
//   - whitespace tolerated on both ends (paste-from-clipboard ergonomic)
//   - empty / undefined / null typed value → blocked
//   - empty / undefined / null expected value → blocked (defensive)
//   - typed must EQUAL expected after trim, not contain or substring

describe("canConfirmRoomDelete", () => {
  it("returns true when typed matches expected exactly", () => {
    expect(
      canConfirmRoomDelete({ typed: "testroom", expected: "testroom" }),
    ).toBe(true);
  });

  it("trims leading/trailing whitespace from typed value", () => {
    expect(
      canConfirmRoomDelete({
        typed: "   testroom   ",
        expected: "testroom",
      }),
    ).toBe(true);
  });

  it("rejects when typed is empty", () => {
    expect(canConfirmRoomDelete({ typed: "", expected: "testroom" })).toBe(
      false,
    );
  });

  it("rejects when typed is whitespace-only", () => {
    expect(
      canConfirmRoomDelete({ typed: "    ", expected: "testroom" }),
    ).toBe(false);
  });

  it("rejects mismatched case (case-sensitive)", () => {
    expect(
      canConfirmRoomDelete({ typed: "TestRoom", expected: "testroom" }),
    ).toBe(false);
  });

  it("rejects substrings", () => {
    expect(
      canConfirmRoomDelete({ typed: "test", expected: "testroom" }),
    ).toBe(false);
  });

  it("rejects superstrings", () => {
    expect(
      canConfirmRoomDelete({
        typed: "testroom2",
        expected: "testroom",
      }),
    ).toBe(false);
  });

  it("defensive: returns false when expected is empty/undefined", () => {
    expect(canConfirmRoomDelete({ typed: "", expected: "" })).toBe(false);
    expect(
      canConfirmRoomDelete({
        typed: "anything",
        expected: undefined as never,
      }),
    ).toBe(false);
  });

  it("defensive: returns false for non-string typed values", () => {
    expect(
      canConfirmRoomDelete({ typed: 42 as never, expected: "testroom" }),
    ).toBe(false);
    expect(
      canConfirmRoomDelete({ typed: null as never, expected: "testroom" }),
    ).toBe(false);
  });
});
