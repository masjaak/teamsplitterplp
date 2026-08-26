import { describe, expect, it } from "vitest";
import { buildProfileMemberDisplay } from "./profile-member-display";

describe("buildProfileMemberDisplay", () => {
  it("uses profile data for nickname/role/rank and linked row for MLBB ID", () => {
    const display = buildProfileMemberDisplay({
      profile: {
        whatsappName: "Mas Reza",
        ingameNickname: "reza",
        ingameNicknameDisplay: "Reza",
        mobileLegendId: "profile-123",
        mainRole: "Gold",
        secondaryRole: "Roam",
        currentRank: "Mythic",
      },
      linkedRow: {
        mlbbNickname: "Old Reza",
        mlbbId: "linked-999",
        role: "Jungler",
        rank: "Legend",
      },
    });

    expect(display).toEqual({
      whatsappName: "Mas Reza",
      nickname: "Reza",
      mlbbId: "linked-999",
      role: "Gold · Roam",
      rank: "Mythic",
      linkedBadge: "Tersambung via ID MLBB",
    });
  });

  it("falls back to linked database fields when profile game fields are empty", () => {
    const display = buildProfileMemberDisplay({
      profile: {
        whatsappName: "Mas Reza",
        ingameNickname: "",
        ingameNicknameDisplay: "",
        mobileLegendId: "",
        mainRole: "",
        secondaryRole: "",
        currentRank: "",
      },
      linkedRow: {
        mlbbNickname: "Old Reza",
        mlbbId: "",
        role: "Jungler",
        rank: "Legend",
      },
    });

    expect(display.nickname).toBe("Old Reza");
    expect(display.mlbbId).toBe("-");
    expect(display.role).toBe("Jungler");
    expect(display.rank).toBe("Legend");
    expect(display.linkedBadge).toBe("Tersambung Database Member");
  });

  it("has no linked badge when no database row is connected", () => {
    const display = buildProfileMemberDisplay({
      profile: {
        whatsappName: "Mas Reza",
        ingameNickname: "reza",
        mobileLegendId: "profile-123",
        mainRole: "Gold",
        currentRank: "Mythic",
      },
      linkedRow: null,
    });

    expect(display.linkedBadge).toBeNull();
  });
});
