// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TournamentWorkspaceHeader } from "./TournamentWorkspaceHeader";

afterEach(cleanup);

describe("Tournament workspace header (Pencil V01.1 mvgRE)", () => {
  it("names the event as the page heading with room, type and format metadata", () => {
    render(
      <TournamentWorkspaceHeader
        name="PLP Community Cup"
        roomCode="plp-cup"
        roomTitle="Room Cup"
        participantMode="team"
        formatPreset="round_robin_to_double"
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "PLP Community Cup" })).toBeTruthy();
    expect(
      screen.getByText("Room plp-cup · Room Cup · 5v5 · Round Robin → double"),
    ).toBeTruthy();
  });

  it("leaves the breadcrumb to the Admin shell", () => {
    const detail = readFileSync("src/features/admin/tournaments/TournamentDetailPage.tsx", "utf8");
    expect(detail).not.toContain('aria-label="Breadcrumb"');
    expect(detail).toContain("<TournamentWorkspaceHeader");
  });
});
