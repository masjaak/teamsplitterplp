import { describe, expect, it } from "vitest";
import {
  isMythicRank,
  validateCreateProfileInput,
  validateMlbbId,
  validateProfilePatch,
} from "./profileValidation";

const validCreateInput = {
  displayName: "Reza",
  plpUsername: "reza.plp",
  discordUsername: "reza.plp",
  whatsappName: "081234567890",
  ingameNickname: "DaddyMissWar",
  mobileLegendId: "28844695",
  mlbbId: "28844695",
  mlbbServer: "1234",
  mlbbServerId: "1234",
  mainRole: "Gold",
  secondaryRole: "Roam",
  currentRank: "Mythical Glory",
  usualPlayTime: "21.00-23.00 WIB",
  province: "Jawa Barat",
  cityOrRegency: "Kota Bekasi",
  district: "Rawalumbu",
  alreadyJoinedCommunityGroup: "no",
  referralName: "Admin",
  reasonToJoin: "Mau mabar santai anti toxic.",
  cultureConsent: true,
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
      whatsappName: "081234567890",
      displayName: "Reza",
      plpUsername: "reza.plp",
      ingameNicknameDisplay: "DaddyMissWar",
      ingameNickname: "daddymisswar",
      mobileLegendId: "28844695",
      mlbbId: "28844695",
      mlbbServer: "1234",
      mlbbServerId: "1234",
      mainRole: "Gold",
      secondaryRole: "Roam",
      currentRank: "Mythical Glory",
      province: "Jawa Barat",
      provinceNormalized: "jawa barat",
      cityOrRegency: "Kota Bekasi",
      cityOrRegencyNormalized: "kota bekasi",
      cultureConsent: true,
      registrationMode: "solo",
      avatar: "https://img.clerk.com/avatar.png",
    });
  });

  it("trims text fields before saving", () => {
    const result = validateCreateProfileInput({
      ...validCreateInput,
      whatsappName: "  +62 812-3456-7890  ",
      ingameNickname: "  DaddyMissWar  ",
      mobileLegendId: "  28844695  ",
      mlbbId: "  28844695  ",
      mlbbServerId: "  1234  ",
      secondaryRole: "  Roam  ",
      avatar: "  https://img.clerk.com/avatar.png  ",
    });

    expect(result.whatsappName).toBe("6281234567890");
    expect(typeof result.whatsappName).toBe("string");
    expect(result.ingameNicknameDisplay).toBe("DaddyMissWar");
    expect(result.ingameNickname).toBe("daddymisswar");
    expect(result.mobileLegendId).toBe("28844695");
    expect(result.mlbbId).toBe("28844695");
    expect(result.mlbbServerId).toBe("1234");
    expect(result.secondaryRole).toBe("Roam");
    expect(result.avatar).toBe("https://img.clerk.com/avatar.png");
  });

  it("rejects empty required fields after trimming", () => {
    expectInvalid(
      () => validateCreateProfileInput({ ...validCreateInput, displayName: "   " }),
      "Nama panggilan wajib diisi.",
    );
    expectInvalid(
      () => validateCreateProfileInput({ ...validCreateInput, ingameNickname: "   " }),
      "Nickname in-game wajib diisi.",
    );
    expectInvalid(
      () =>
        validateCreateProfileInput({
          ...validCreateInput,
          mobileLegendId: "   ",
          mlbbId: "   ",
        }),
      "Mobile Legends ID wajib diisi.",
    );
    expectInvalid(
      () => validateCreateProfileInput({ ...validCreateInput, province: "   " }),
      "Provinsi wajib diisi.",
    );
    expectInvalid(
      () => validateCreateProfileInput({ ...validCreateInput, cityOrRegency: "   " }),
      "Kota/Kabupaten wajib diisi.",
    );
    expectInvalid(
      () => validateCreateProfileInput({ ...validCreateInput, whatsappName: "   " }),
      "Masukkan nomor WhatsApp berupa angka.",
    );
  });

  it("does not require legacy PLP username or MLBB server", () => {
    const result = validateCreateProfileInput({
      ...validCreateInput,
      plpUsername: undefined,
      mlbbServer: undefined,
      mlbbServerId: undefined,
    });

    expect(result.plpUsername).toBeUndefined();
    expect(result.mlbbServer).toBeUndefined();
    expect(result.whatsappName).toBe("081234567890");
  });

  it("does not require usual play time", () => {
    const result = validateCreateProfileInput({
      ...validCreateInput,
      usualPlayTime: undefined,
    });

    expect(result.usualPlayTime).toBeUndefined();
  });

  it("rejects invalid WhatsApp input when the frontend is bypassed", () => {
    expectInvalid(
      () => validateCreateProfileInput({ ...validCreateInput, whatsappName: "Reza Pahlevi" }),
      "Masukkan nomor WhatsApp berupa angka.",
    );
    expectInvalid(
      () => validateCreateProfileInput({ ...validCreateInput, whatsappName: "@MasJak" }),
      "Masukkan nomor WhatsApp berupa angka.",
    );
    expectInvalid(
      () => validateCreateProfileInput({ ...validCreateInput, whatsappName: "0812abc789" }),
      "Masukkan nomor WhatsApp berupa angka.",
    );
    expectInvalid(
      () => validateCreateProfileInput({ ...validCreateInput, whatsappName: "0812345" }),
      "Nomor WhatsApp tidak valid.",
    );
    expectInvalid(
      () => validateProfilePatch({ whatsappName: "1012345678" }),
      "Gunakan format 08xxxxxxxxxx atau 62xxxxxxxxxx.",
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

  it("accepts integer rank stars for Mythic-level ranks", () => {
    expect(
      validateCreateProfileInput({
        ...validCreateInput,
        currentRank: "Mythical Immortal",
        currentRankStars: 150,
      }),
    ).toMatchObject({
      currentRank: "Mythical Immortal",
      currentRankStars: 150,
    });
    expect(validateProfilePatch({ currentRank: "Mythic", currentRankStars: 0 })).toMatchObject({
      currentRank: "Mythic",
      currentRankStars: 0,
    });
  });

  it("defaults missing Mythic-level rank stars to 0", () => {
    expect(
      validateCreateProfileInput({ ...validCreateInput, currentRank: "Mythical Glory" }),
    ).toMatchObject({
      currentRank: "Mythical Glory",
      currentRankStars: 0,
    });
  });

  it("clears rank stars for Legend and below", () => {
    expect(
      validateCreateProfileInput({
        ...validCreateInput,
        currentRank: "Legend",
        currentRankStars: 999,
      }),
    ).toMatchObject({
      currentRank: "Legend",
      currentRankStars: undefined,
    });
    expect(validateProfilePatch({ currentRank: "Epic", currentRankStars: 50 })).toMatchObject({
      currentRank: "Epic",
      currentRankStars: undefined,
    });
  });

  it("rejects invalid rank stars", () => {
    expectInvalid(
      () => validateProfilePatch({ currentRank: "Mythic", currentRankStars: -1 }),
      "Jumlah Bintang tidak valid.",
    );
    expectInvalid(
      () => validateProfilePatch({ currentRank: "Mythic", currentRankStars: 1.5 }),
      "Jumlah Bintang tidak valid.",
    );
    expectInvalid(
      () => validateProfilePatch({ currentRank: "Mythic", currentRankStars: 10000 }),
      "Jumlah Bintang tidak valid.",
    );
  });

  it("identifies Mythic-level ranks for conditional UI", () => {
    expect(isMythicRank("Mythic")).toBe(true);
    expect(isMythicRank("Mythical Honor")).toBe(true);
    expect(isMythicRank("Mythical Glory")).toBe(true);
    expect(isMythicRank("Mythical Immortal")).toBe(true);
    expect(isMythicRank("Legend")).toBe(false);
  });

  it("accepts current MLBB ID formats and rejects invalid values", () => {
    expect(validateMlbbId("28844695")).toBe("28844695");

    expectInvalid(() => validateMlbbId("player-abc"), "Mobile Legends ID tidak valid.");
    expectInvalid(() => validateMlbbId("123 abc 456"), "Mobile Legends ID tidak valid.");
    expectInvalid(() => validateMlbbId("28844695 (1234)"), "Mobile Legends ID tidak valid.");
  });

  it("rejects control characters in submitted text", () => {
    expectInvalid(
      () => validateCreateProfileInput({ ...validCreateInput, ingameNickname: "Daddy\nWar" }),
      "Nickname in-game mengandung karakter tidak valid.",
    );
  });

  it("rejects suspicious html/script payloads in onboarding text", () => {
    expectInvalid(
      () =>
        validateCreateProfileInput({
          ...validCreateInput,
          reasonToJoin: "<script>alert(1)</script>",
        }),
      "Alasan join mengandung karakter tidak valid.",
    );
  });

  it("does not require exact address fields", () => {
    const result = validateCreateProfileInput({
      ...validCreateInput,
      district: undefined,
    });

    expect(result.province).toBe("Jawa Barat");
    expect(result.cityOrRegency).toBe("Kota Bekasi");
    expect(result.district).toBeUndefined();
  });

  it("keeps normalized nickname behavior compatible in patches", () => {
    const result = validateProfilePatch({ ingameNickname: "  HumbleGod  " });

    expect(result.ingameNicknameDisplay).toBe("HumbleGod");
    expect(result.ingameNickname).toBe("humblegod");
  });
});
