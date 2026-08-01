import { describe, expect, it } from "vitest";
import { findLinkedTournament } from "./tournament-room-binding";

const rows = [
  {
    _id: "season-3-current",
    roomId: "room-tn6uxn",
    name: "PLP Tourney Season 3",
    status: "draft",
  },
  {
    _id: "season-3-archived",
    roomId: "room-tn6uxn",
    name: "PLP Tourney Season 3",
    status: "archived",
  },
  {
    _id: "august-current",
    roomId: "room-turney17agus",
    name: "TURNAMEN 17 AGUSTUS",
    status: "ready",
  },
  {
    _id: "same-name-wrong-room",
    roomId: "other-room",
    name: "PLP Tourney Season 3",
    status: "ready",
  },
] as const;

describe("canonical tournament → room binding", () => {
  it("selects the non-archived tournament by exact room ID", () => {
    expect(findLinkedTournament(rows, "room-tn6uxn")?._id).toBe("season-3-current");
    expect(findLinkedTournament(rows, "room-turney17agus")?._id).toBe("august-current");
  });

  it("never falls back to a matching tournament name", () => {
    expect(findLinkedTournament(rows, "missing-room")).toBeUndefined();
  });
});
