import { describe, expect, it } from "vitest";
import { assignSubstituteRoles } from "./tournament_substitution";
const roster = [
  {
    playerId: "a",
    displayName: "A",
    nickname: "A",
    primaryRole: "Roamer",
    secondaryRole: "Jungler",
    rank: "Mythic",
    rankStars: 30,
    assignedRole: "Roamer",
    fallbackUsed: false,
  },
  {
    playerId: "b",
    displayName: "B",
    nickname: "B",
    primaryRole: "Jungler",
    secondaryRole: "Roamer",
    rank: "Mythic",
    rankStars: 30,
    assignedRole: "Jungler",
    fallbackUsed: false,
  },
  {
    playerId: "c",
    displayName: "C",
    nickname: "C",
    primaryRole: "Midlaner",
    secondaryRole: "Jungler",
    rank: "Mythic",
    rankStars: 30,
    assignedRole: "Midlaner",
    fallbackUsed: false,
  },
  {
    playerId: "d",
    displayName: "D",
    nickname: "D",
    primaryRole: "Goldlaner",
    secondaryRole: "Roamer",
    rank: "Mythic",
    rankStars: 30,
    assignedRole: "Goldlaner",
    fallbackUsed: false,
  },
  {
    playerId: "e",
    displayName: "E",
    nickname: "E",
    primaryRole: "Explaner",
    secondaryRole: "Jungler",
    rank: "Mythic",
    rankStars: 30,
    assignedRole: "Explaner",
    fallbackUsed: false,
  },
];
describe("post-lock substitution role assignment", () => {
  it("keeps five distinct supported roles and prefers a primary role", () => {
    const result = assignSubstituteRoles([
      ...roster.slice(1),
      {
        playerId: "x",
        displayName: "X",
        nickname: "X",
        primaryRole: "Jungler",
        secondaryRole: "Roamer",
        rank: "Mythic",
        rankStars: 40,
        assignedRole: "",
        fallbackUsed: false,
      },
    ]);
    expect(result).toHaveLength(5);
    expect(new Set(result.map((row) => row.assignedRole))).toEqual(
      new Set(["Roamer", "Jungler", "Midlaner", "Goldlaner", "Explaner"]),
    );
    expect(result.find((row) => row.playerId === "x")?.assignedRole).toBe("Jungler");
    expect(result.find((row) => row.playerId === "x")?.fallbackUsed).toBe(false);
    expect(result.find((row) => row.playerId === "b")?.assignedRole).toBe("Roamer");
    expect(result.find((row) => row.playerId === "b")?.fallbackUsed).toBe(true);
  });
  it("fails without full role coverage", () => {
    expect(() =>
      assignSubstituteRoles([
        ...roster.slice(1),
        {
          playerId: "x",
          displayName: "X",
          nickname: "X",
          primaryRole: "Support",
          secondaryRole: "Flex",
          rank: "Mythic",
          rankStars: 40,
          assignedRole: "",
          fallbackUsed: false,
        },
      ]),
    ).toThrow("lima role");
  });
});
