import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  buildHubLinkUrl,
  decideProfileWriteback,
  emailHash,
  parseHubProfile,
  verifyProfileSignature,
} from "./plp-hub-integration.ts";

const secret = "fixture-secret-that-is-at-least-32-chars";
const sign = (time: string, raw: string) =>
  createHmac("sha256", secret).update(`profil:${time}:${raw}`).digest("hex");

describe("email_hash (kontrak 4.1)", () => {
  it("hashes the trimmed lowercase email as 64 hex chars", () => {
    const expected = createHmac("sha256", secret).update("email:pak@contoh.id").digest("hex");
    expect(emailHash(secret, "  Pak@Contoh.ID ")).toBe(expected);
    expect(expected).toMatch(/^[a-f0-9]{64}$/);
  });
});

describe("Hubungkan link (kontrak 4.2)", () => {
  it("signs base64url JSON {mid, exp, n} with hubung: prefix and expires within 15 minutes", () => {
    const now = 1_000_000;
    const url = new URL(buildHubLinkUrl(secret, "profile-a", now, "nonce-123456"));
    expect(url.origin).toBe("https://plp-hub.pakloginpak.workers.dev");
    const [isi, ttd] = (url.searchParams.get("hubungkan") ?? "").split(".");
    expect(ttd).toBe(createHmac("sha256", secret).update(`hubung:${isi}`).digest("base64url"));
    expect(isi).not.toContain("=");
    const body = JSON.parse(Buffer.from(isi, "base64url").toString());
    expect(body).toEqual({ mid: "profile-a", exp: now + 10 * 60_000, n: "nonce-123456" });
  });
});

describe("profile signature (kontrak 4.3)", () => {
  const now = 1_800_000_000_000;
  const raw = '{"member_id":"m-1"}';
  it("accepts the HMAC over the raw body within 5 minutes", () => {
    const t = String(now - 60_000);
    expect(verifyProfileSignature(secret, t, sign(t, raw), raw, now)).toBe(true);
  });
  it("rejects a wrong signature, a re-serialised body, a missing header and a stale clock", () => {
    const t = String(now);
    expect(verifyProfileSignature(secret, t, sign(t, raw).replace(/.$/, "0"), raw, now)).toBe(
      false,
    );
    expect(verifyProfileSignature(secret, t, sign(t, raw), '{"member_id": "m-1"}', now)).toBe(
      false,
    );
    expect(verifyProfileSignature(secret, null, sign(t, raw), raw, now)).toBe(false);
    expect(verifyProfileSignature(secret, t, null, raw, now)).toBe(false);
    const old = String(now - 5 * 60_000 - 1);
    expect(verifyProfileSignature(secret, old, sign(old, raw), raw, now)).toBe(false);
  });
});

const valid = {
  member_id: "profile-a",
  nickname: "GalonPro",
  game_id: "55667788",
  server_id: "2233",
  whatsapp: "081234567890",
  roles: ["Gold Lane", "EXP"],
  heroes: ["Ling", "Fanny", "Hayabusa"],
  updated_at: "2026-12-20T06:40:00.000Z",
};

describe("parseHubProfile", () => {
  it("maps Hub roles to TeamSplitter roles and drops WhatsApp", () => {
    const parsed = parseHubProfile(valid);
    expect(parsed).toEqual({
      memberId: "profile-a",
      nickname: "GalonPro",
      gameId: "55667788",
      serverId: "2233",
      roles: ["Gold", "EXP"],
      heroes: ["Ling", "Fanny", "Hayabusa"],
      updatedAt: Date.parse(valid.updated_at),
    });
    expect(JSON.stringify(parsed)).not.toContain("0812");
  });
  it("ignores unknown keys such as tier instead of storing or rejecting them", () => {
    expect(parseHubProfile({ ...valid, tier: "SSS", rating: 9 })).toEqual(parseHubProfile(valid));
  });
  it.each([
    ["non-object", null],
    ["missing member", { ...valid, member_id: "" }],
    ["non-digit game id", { ...valid, game_id: "55a" }],
    ["unknown role", { ...valid, roles: ["Carry", "EXP"] }],
    ["duplicate role", { ...valid, roles: ["EXP", "EXP"] }],
    ["too many heroes", { ...valid, heroes: ["a", "b", "c", "d"] }],
    ["bad timestamp", { ...valid, updated_at: "kemarin" }],
  ])("rejects %s", (_name, body) => {
    expect(parseHubProfile(body)).toBeNull();
  });
});

describe("decideProfileWriteback state machine", () => {
  const incoming = parseHubProfile(valid)!;
  const base = {
    _id: "profile-a",
    ingameNickname: "galonlama",
    mobileLegendId: "11112222",
    mainRole: "Mid",
    secondaryRole: "Roam",
    updatedAt: incoming.updatedAt - 1,
  };
  const now = incoming.updatedAt + 1000;

  it("saved: stores the Hub snapshot, applies roles, never overwrites identity", () => {
    const d = decideProfileWriteback(base, incoming, now);
    expect(d.state).toBe("saved");
    if (d.state !== "saved") return;
    expect(d.rolesApplied).toBe(true);
    expect(d.next).toMatchObject({
      ingameNickname: "galonlama",
      mobileLegendId: "11112222",
      mainRole: "Gold",
      secondaryRole: "EXP",
      updatedAt: incoming.updatedAt,
      hubProfile: {
        nickname: "GalonPro",
        gameId: "55667788",
        updatedAt: incoming.updatedAt,
        receivedAt: now,
      },
    });
  });

  it("saved without roles: a newer local TeamSplitter edit keeps its roles", () => {
    const d = decideProfileWriteback({ ...base, updatedAt: incoming.updatedAt + 1 }, incoming, now);
    expect(d).toMatchObject({
      state: "saved",
      rolesApplied: false,
      next: { mainRole: "Mid", secondaryRole: "Roam" },
    });
  });

  it("outdated: a duplicate or older retry changes nothing", () => {
    const stored = { ...base, hubProfile: { updatedAt: incoming.updatedAt } };
    expect(decideProfileWriteback(stored, incoming, now).state).toBe("outdated");
    expect(
      decideProfileWriteback(
        { ...base, hubProfile: { updatedAt: incoming.updatedAt + 5 } },
        incoming,
        now,
      ).state,
    ).toBe("outdated");
  });

  it("invalid: a version from the future is rejected", () => {
    expect(decideProfileWriteback(base, incoming, incoming.updatedAt - 6 * 60_000).state).toBe(
      "invalid",
    );
  });
});
