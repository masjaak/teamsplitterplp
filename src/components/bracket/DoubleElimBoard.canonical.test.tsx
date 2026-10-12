// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DoubleElimBoard } from "./DoubleElimBoard";
import type { BracketMatchRow } from "@/lib/brackets";
afterEach(cleanup);
const row = (id: string, number: number, fields: Partial<BracketMatchRow>): BracketMatchRow => ({
  _id: id,
  bracketId: "stage",
  roomCode: "",
  round: 1,
  matchNumber: number,
  status: "Upcoming",
  createdAt: 0,
  updatedAt: 0,
  ...fields,
});

describe("canonical double elimination display", () => {
  it("separates upper/lower/finals and preserves loser feeds and the pending reset", () => {
    render(
      <DoubleElimBoard
        mode="public"
        players={[]}
        matches={[
          row("upper", 1, {
            bracketSection: "winner",
            teamAName: "Alpha",
            teamBName: "Beta",
            nextMatchId: "gf1",
            nextSlot: "A",
            loserNextMatchId: "lower",
            loserNextSlot: "A",
          }),
          row("lower", 2, { bracketSection: "loser", nextMatchId: "gf1", nextSlot: "B" }),
          row("gf1", 3, {
            bracketSection: "grand_final",
            nextMatchId: "reset",
            nextSlot: "A",
            loserNextMatchId: "reset",
            loserNextSlot: "B",
          }),
          row("reset", 4, {
            bracketSection: "grand_final",
            round: 2,
            matchKey: "de-gf-reset",
            tournamentMatchStatus: "conditional",
          }),
        ]}
      />,
    );
    expect(screen.getByRole("heading", { name: "Upper Bracket" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Lower Bracket" })).toBeTruthy();
    expect(screen.getByText("Kalah Match 1")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Kalah → Match 2" }).getAttribute("href")).toBe(
      "#plp-bracket-match-lower",
    );
    expect(screen.getByText("Menunggu GF1")).toBeTruthy();
    expect(screen.getAllByText("Grand Final Reset").length).toBeGreaterThan(0);
  });
});
