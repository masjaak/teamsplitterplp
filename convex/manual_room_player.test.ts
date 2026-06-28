import { describe, expect, it } from "vitest";
import { evaluateManualRoomPlayerAdd, normalizeManualPlayerKey } from "./manual_room_player";
import { normalizeAdminManualPlayerInput } from "./players";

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

describe("admin manual player input", () => {
  it("supports full test player fields", () => {
    const normalized = normalizeAdminManualPlayerInput({
      displayName: "Test Jungler 120",
      nickname: "jungletest120",
      mlbbId: "12345678",
      rank: "Mythical Immortal",
      rankStars: 120,
      mainRole: "Jungler",
      secondaryRole: "Goldlaner",
    });

    expect(normalized).toEqual({
      name: "Test Jungler 120",
      nickname: "jungletest120",
      mlbbId: "12345678",
      rank: "Mythical Immortal",
      rankStars: 120,
      mainRole: "Jungler",
      secondaryRole: "Goldlaner",
    });
    expect(normalized).not.toHaveProperty("teamName");
    expect(normalized).not.toHaveProperty("assignedRole");
  });

  it("defaults empty Mythic-level stars to 0", () => {
    expect(
      normalizeAdminManualPlayerInput({
        displayName: "Test Mythic",
        nickname: "testmythic",
        rank: "Mythic",
        mainRole: "Midlaner",
      }).rankStars,
    ).toBe(0);
  });

  it("clears rank stars below Mythic", () => {
    expect(
      normalizeAdminManualPlayerInput({
        displayName: "Test Legend",
        nickname: "testlegend",
        rank: "Legend",
        rankStars: 999,
        mainRole: "Roamer",
      }).rankStars,
    ).toBeUndefined();
  });

  it("rejects equal main and secondary roles", () => {
    expect(() =>
      normalizeAdminManualPlayerInput({
        displayName: "Bad Roles",
        nickname: "badroles",
        rank: "Mythical Glory",
        mainRole: "Goldlaner",
        secondaryRole: "Goldlaner",
      }),
    ).toThrow("Role cadangan tidak boleh sama dengan role utama.");
  });

  it("requires rank and main role for admin manual players", () => {
    expect(() =>
      normalizeAdminManualPlayerInput({
        displayName: "Missing Rank",
        nickname: "missingrank",
        mainRole: "Roamer",
      }),
    ).toThrow("Rank wajib diisi.");

    expect(() =>
      normalizeAdminManualPlayerInput({
        displayName: "Missing Role",
        nickname: "missingrole",
        rank: "Mythic",
      }),
    ).toThrow("Role utama wajib diisi.");
  });

  it("rejects invalid rankStars", () => {
    expect(() =>
      normalizeAdminManualPlayerInput({
        displayName: "Invalid Stars",
        nickname: "invalidstars",
        rank: "Mythic",
        rankStars: 10000,
        mainRole: "Jungler",
      }),
    ).toThrow("Jumlah Bintang tidak valid.");
  });
});
