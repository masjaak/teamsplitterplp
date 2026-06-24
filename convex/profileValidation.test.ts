import { describe, expect, it } from "vitest";
import {
  validateCreateProfileInput,
  validateMlbbId,
  validateProfilePatch,
} from "./profileValidation";

const validCreateInput = {
  whatsappName: "Reza Pahlevi",
  ingameNickname: "DaddyMissWar",
  mobileLegendId: "28844695 (1234)",
  mainRole: "Gold",
  secondaryRole: "Roam",
  currentRank: "Mythical Glory",
  registrationMode: "solo",
  avatar: "https://img.clerk.com/avatar.png",
};

function expectInvalid(fn: () => unknown, message: string) {
  expect(fn).toThrow(message);
}

describe("profile backend validation", () => {
  it("accepts valid create input and preserves nickname display casing", () => {
    const result = validateCreateProfileInput(validCreateInput);

    expect(result).toMatchObject({
      whatsappName: "Reza Pahlevi",
      ingameNicknameDisplay: "DaddyMissWar",
      ingameNickname: "daddymisswar",
      mobileLegendId: "28844695 (1234)",
      mainRole: "Gold",
      secondaryRole: "Roam",
      currentRank: "Mythical Glory",
      registrationMode: "solo",
      avatar: "https://img.clerk.com/avatar.png",
    });
  });

  it("trims text fields before saving", () => {
    const result = validateCreateProfileInput({
      ...validCreateInput,
      whatsappName: "  Reza Pahlevi  ",
      ingameNickname: "  DaddyMissWar  ",
      mobileLegendId: "  28844695 (Server 1234)  ",
      secondaryRole: "  Roam  ",
      avatar: "  https://img.clerk.com/avatar.png  ",
    });

    expect(result.whatsappName).toBe("Reza Pahlevi");
    expect(result.ingameNicknameDisplay).toBe("DaddyMissWar");
    expect(result.ingameNickname).toBe("daddymisswar");
    expect(result.mobileLegendId).toBe("28844695 (Server 1234)");
    expect(result.secondaryRole).toBe("Roam");
    expect(result.avatar).toBe("https://img.clerk.com/avatar.png");
  });

  it("rejects empty required fields after trimming", () => {
    expectInvalid(
      () => validateCreateProfileInput({ ...validCreateInput, whatsappName: "   " }),
      "Nama WhatsApp wajib diisi.",
    );
    expectInvalid(
      () => validateCreateProfileInput({ ...validCreateInput, ingameNickname: "   " }),
      "Nickname in-game wajib diisi.",
    );
    expectInvalid(
      () => validateCreateProfileInput({ ...validCreateInput, mobileLegendId: "   " }),
      "Mobile Legends ID wajib diisi.",
    );
  });

  it("rejects too-long profile text", () => {
    expectInvalid(
      () => validateCreateProfileInput({ ...validCreateInput, whatsappName: "a".repeat(81) }),
      "Nama WhatsApp terlalu panjang (max 80 karakter).",
    );
    expectInvalid(
      () => validateCreateProfileInput({ ...validCreateInput, ingameNickname: "a".repeat(33) }),
      "Nickname in-game terlalu panjang (max 32 karakter).",
    );
  });

  it("rejects invalid roles and accepts valid roles", () => {
    expect(validateProfilePatch({ mainRole: "EXP", secondaryRole: "Mid" })).toMatchObject({
      mainRole: "EXP",
      secondaryRole: "Mid",
    });

    expectInvalid(() => validateProfilePatch({ mainRole: "Mage" }), "Main role tidak valid.");
    expectInvalid(
      () => validateProfilePatch({ secondaryRole: "Mage" }),
      "Secondary role tidak valid.",
    );
  });

  it("rejects invalid ranks and accepts valid ranks", () => {
    expect(validateProfilePatch({ currentRank: "Mythical Immortal" })).toMatchObject({
      currentRank: "Mythical Immortal",
    });

    expectInvalid(() => validateProfilePatch({ currentRank: "Immortal 999" }), "Rank tidak valid.");
  });

  it("accepts current MLBB ID formats and rejects invalid values", () => {
    expect(validateMlbbId("28844695")).toBe("28844695");
    expect(validateMlbbId("28844695 (1234)")).toBe("28844695 (1234)");
    expect(validateMlbbId("28844695(Server 1234)")).toBe("28844695(Server 1234)");
    expect(validateMlbbId("28844695 - 1234")).toBe("28844695 - 1234");

    expectInvalid(() => validateMlbbId("player-abc"), "Mobile Legends ID tidak valid.");
    expectInvalid(() => validateMlbbId("123 abc 456"), "Mobile Legends ID tidak valid.");
  });

  it("rejects control characters in submitted text", () => {
    expectInvalid(
      () => validateCreateProfileInput({ ...validCreateInput, whatsappName: "Reza\u0000Pahlevi" }),
      "Nama WhatsApp mengandung karakter tidak valid.",
    );
    expectInvalid(
      () => validateCreateProfileInput({ ...validCreateInput, ingameNickname: "Daddy\nWar" }),
      "Nickname in-game mengandung karakter tidak valid.",
    );
  });

  it("keeps normalized nickname behavior compatible in patches", () => {
    const result = validateProfilePatch({ ingameNickname: "  HumbleGod  " });

    expect(result.ingameNicknameDisplay).toBe("HumbleGod");
    expect(result.ingameNickname).toBe("humblegod");
  });
});
