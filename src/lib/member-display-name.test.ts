import { describe, expect, it } from "vitest";
import { getPreferredMemberDisplayName } from "./member-display-name";

// Display-name priority for greetings. Preserves original casing —
// NEVER lowercases, NEVER fabricates casing via capitalize().
//   1. profile.ingameNicknameDisplay  (original casing)
//   2. profile.ingameNickname         (legacy lowercased fallback)
//   3. user.fullName
//   4. user.firstName
//   5. user.username
//   6. email prefix
//   7. "Pak"
describe("getPreferredMemberDisplayName", () => {
  it("prefers the display nickname with original casing", () => {
    expect(
      getPreferredMemberDisplayName({
        profile: {
          ingameNicknameDisplay: "DaddyMissWar",
          ingameNickname: "daddymisswar",
        },
      }),
    ).toBe("DaddyMissWar");
  });

  it("falls back to legacy lowercased nickname when no display field", () => {
    expect(
      getPreferredMemberDisplayName({
        profile: { ingameNickname: "daddymisswar" },
      }),
    ).toBe("daddymisswar");
  });

  it("profile nickname beats Clerk username/fullName", () => {
    expect(
      getPreferredMemberDisplayName({
        profile: { ingameNicknameDisplay: "HumbleGod" },
        user: { username: "someoneelse", fullName: "Real Name" },
      }),
    ).toBe("HumbleGod");
  });

  it("falls back to Clerk fullName → firstName → username", () => {
    expect(getPreferredMemberDisplayName({ user: { fullName: "Mas Jak" } })).toBe(
      "Mas Jak",
    );
    expect(
      getPreferredMemberDisplayName({ user: { firstName: "Jak" } }),
    ).toBe("Jak");
    expect(
      getPreferredMemberDisplayName({ user: { username: "MasJak" } }),
    ).toBe("MasJak");
  });

  it("falls back to email prefix", () => {
    expect(
      getPreferredMemberDisplayName({
        user: { email: "DaddyMissWar@gmail.com" },
      }),
    ).toBe("DaddyMissWar");
  });

  it("falls back to 'Pak' when everything is missing/blank", () => {
    expect(getPreferredMemberDisplayName({})).toBe("Pak");
    expect(
      getPreferredMemberDisplayName({
        profile: { ingameNicknameDisplay: "   " },
        user: { fullName: "  " },
      }),
    ).toBe("Pak");
  });

  it("never lowercases the chosen display value", () => {
    expect(
      getPreferredMemberDisplayName({
        profile: { ingameNicknameDisplay: "n.1.c.S" },
      }),
    ).toBe("n.1.c.S");
  });

  it("trims surrounding whitespace", () => {
    expect(
      getPreferredMemberDisplayName({
        profile: { ingameNicknameDisplay: "  DaddyMissWar  " },
      }),
    ).toBe("DaddyMissWar");
  });
});
