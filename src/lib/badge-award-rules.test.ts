import { describe, it, expect } from "vitest";
import {
  deriveBracketBadgeAwards,
  dedupeAgainstExisting,
  normaliseNickname,
} from "./badge-award-rules";

describe("normaliseNickname", () => {
  it("lowercases", () => {
    expect(normaliseNickname("DaddyMissWar")).toBe("daddymisswar");
  });
  it("strips whitespace", () => {
    expect(normaliseNickname(" pak Login ")).toBe("paklogin");
  });
});

describe("deriveBracketBadgeAwards", () => {
  const players = [
    { _id: "a", nickname: "DaddyMissWar", teamName: "Push Rank RT" },
    { _id: "b", nickname: "Jumawa", teamName: "Push Rank RT" },
    { _id: "c", nickname: "Pablo", teamName: "Cilegon Squad" },
    { _id: "d", nickname: "Reza", teamName: null }, // not assigned
  ];

  it("returns [] when bracket not Finished", () => {
    const out = deriveBracketBadgeAwards({
      bracket: { status: "Active", championTeamName: "Push Rank RT" },
      players,
    });
    expect(out).toEqual([]);
  });

  it("returns [] when championTeamName missing", () => {
    const out = deriveBracketBadgeAwards({
      bracket: { status: "Finished", championTeamName: null },
      players,
    });
    expect(out).toEqual([]);
  });

  it("returns [] when players empty", () => {
    const out = deriveBracketBadgeAwards({
      bracket: { status: "Finished", championTeamName: "X" },
      players: [],
    });
    expect(out).toEqual([]);
  });

  it("awards champion badge to all champion-team players", () => {
    const out = deriveBracketBadgeAwards({
      bracket: { status: "Finished", championTeamName: "Push Rank RT" },
      players,
    });
    expect(out).toHaveLength(2);
    expect(out.every((a) => a.tier === "champion")).toBe(true);
    expect(out.map((a) => a.nicknameNorm).sort()).toEqual([
      "daddymisswar",
      "jumawa",
    ]);
  });

  it("includes season label when provided", () => {
    const out = deriveBracketBadgeAwards({
      bracket: { status: "Finished", championTeamName: "Push Rank RT" },
      players,
      season: 1,
    });
    expect(out[0].label).toBe("Juara S1");
    expect(out[0].season).toBe(1);
  });

  it("falls back to team-name label when no season", () => {
    const out = deriveBracketBadgeAwards({
      bracket: { status: "Finished", championTeamName: "Push Rank RT" },
      players,
    });
    expect(out[0].label).toBe("Juara — Push Rank RT");
  });

  it("skips players with no teamName", () => {
    const out = deriveBracketBadgeAwards({
      bracket: { status: "Finished", championTeamName: "Push Rank RT" },
      players,
    });
    expect(out.find((a) => a.nicknameNorm === "reza")).toBeUndefined();
  });

  it("skips runner-up by default", () => {
    const out = deriveBracketBadgeAwards({
      bracket: {
        status: "Finished",
        championTeamName: "Push Rank RT",
        runnerUpTeamName: "Cilegon Squad",
      },
      players,
    });
    expect(out.every((a) => a.tier === "champion")).toBe(true);
    expect(out).toHaveLength(2);
  });

  it("includes finalist badge when includeFinalists=true", () => {
    const out = deriveBracketBadgeAwards({
      bracket: {
        status: "Finished",
        championTeamName: "Push Rank RT",
        runnerUpTeamName: "Cilegon Squad",
      },
      players,
      includeFinalists: true,
    });
    expect(out).toHaveLength(3);
    expect(out.find((a) => a.nicknameNorm === "pablo")?.tier).toBe(
      "finalist",
    );
  });
});

describe("dedupeAgainstExisting", () => {
  const derived = [
    {
      nicknameNorm: "daddymisswar",
      displayName: "DaddyMissWar",
      tier: "champion" as const,
      label: "Juara S2",
      season: 2,
    },
    {
      nicknameNorm: "jumawa",
      displayName: "Jumawa",
      tier: "champion" as const,
      label: "Juara S2",
      season: 2,
    },
  ];

  it("returns all when nothing existing", () => {
    expect(dedupeAgainstExisting(derived, [])).toEqual(derived);
  });

  it("filters out existing matching tuple", () => {
    const out = dedupeAgainstExisting(derived, [
      { nicknameNorm: "daddymisswar", tier: "champion", season: 2 },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].nicknameNorm).toBe("jumawa");
  });

  it("keeps when season differs", () => {
    const out = dedupeAgainstExisting(derived, [
      { nicknameNorm: "daddymisswar", tier: "champion", season: 1 },
    ]);
    expect(out).toHaveLength(2);
  });

  it("keeps when tier differs", () => {
    const out = dedupeAgainstExisting(derived, [
      { nicknameNorm: "daddymisswar", tier: "mvp", season: 2 },
    ]);
    expect(out).toHaveLength(2);
  });

  it("treats missing season as wildcard match for missing season", () => {
    const noSeason = [
      {
        ...derived[0],
        season: undefined,
        label: "x",
      },
    ];
    expect(
      dedupeAgainstExisting(noSeason, [
        { nicknameNorm: "daddymisswar", tier: "champion", season: null },
      ]),
    ).toHaveLength(0);
  });
});
