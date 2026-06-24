import { describe, expect, it } from "vitest";
import { evaluateManualRoomPlayerAdd, normalizeManualPlayerKey } from "./manual_room_player";

describe("manual room player add guards", () => {
  it("allows a clean manual add when room has capacity", () => {
    const decision = evaluateManualRoomPlayerAdd({
      candidate: {
        profileId: "profile_1",
        memberRowId: "member_1",
        mlbbId: "12345678 (1234)",
        nickname: "BapakMid",
      },
      existingPlayers: [],
      validCount: 4,
      maxPlayers: 5,
      allowQuotaOverride: false,
    });

    expect(decision.state).toBe("allowed");
  });

  it("blocks duplicate profile, member row, MLBB ID, then nickname fallback", () => {
    const existingPlayers = [
      {
        profileId: "profile_1",
        memberRowId: "member_1",
        mlbbId: "12345678-1234",
        nickname: "BapakMid",
      },
    ];

    expect(
      evaluateManualRoomPlayerAdd({
        candidate: { profileId: "profile_1", nickname: "Other" },
        existingPlayers,
        validCount: 1,
        maxPlayers: 5,
        allowQuotaOverride: false,
      }).state,
    ).toBe("duplicate");
    expect(
      evaluateManualRoomPlayerAdd({
        candidate: { memberRowId: "member_1", nickname: "Other" },
        existingPlayers,
        validCount: 1,
        maxPlayers: 5,
        allowQuotaOverride: false,
      }).state,
    ).toBe("duplicate");
    expect(
      evaluateManualRoomPlayerAdd({
        candidate: { mlbbId: "12345678 (1234)", nickname: "Other" },
        existingPlayers,
        validCount: 1,
        maxPlayers: 5,
        allowQuotaOverride: false,
      }).state,
    ).toBe("duplicate");
    expect(
      evaluateManualRoomPlayerAdd({
        candidate: { nickname: " bapakmid " },
        existingPlayers,
        validCount: 1,
        maxPlayers: 5,
        allowQuotaOverride: false,
      }).state,
    ).toBe("duplicate");
  });

  it("blocks full quota unless an explicit override is passed", () => {
    expect(
      evaluateManualRoomPlayerAdd({
        candidate: { nickname: "NewReserve" },
        existingPlayers: [],
        validCount: 5,
        maxPlayers: 5,
        allowQuotaOverride: false,
      }),
    ).toEqual({ state: "quota_full", reason: "Kuota room sudah penuh." });

    expect(
      evaluateManualRoomPlayerAdd({
        candidate: { nickname: "NewReserve" },
        existingPlayers: [],
        validCount: 5,
        maxPlayers: 5,
        allowQuotaOverride: true,
      }).state,
    ).toBe("override_allowed");
  });

  it("normalizes MLBB IDs and nicknames for stable duplicate keys", () => {
    expect(normalizeManualPlayerKey(" 12345678 (1234) ")).toBe("123456781234");
    expect(normalizeManualPlayerKey(" Bapak Mid ")).toBe("bapak mid");
  });
});
