// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TeamDraftBoard } from "./TeamDraftBoard";

afterEach(cleanup);

const player = (playerId: string, nickname: string, assignedRole = "Tank") => ({
  playerId,
  nickname,
  displayName: nickname,
  rank: "Mythic",
  rankStars: 0,
  assignedRole,
  fallbackUsed: false,
});
const preview = {
  teamCount: 2,
  teams: [
    { teamIndex: 1, teamName: "A", players: [player("a", "Ari"), player("b", "Budi")] },
    { teamIndex: 2, teamName: "B", players: [player("c", "Caca"), player("d", "Dodi")] },
  ],
} as never;

function setup(initial?: never) {
  const onSave = vi.fn(async () => {});
  const onPublish = vi.fn(async () => {});
  render(
    <TeamDraftBoard
      preview={preview}
      teamSize={2}
      initialTeams={initial}
      busy={false}
      onSave={onSave}
      onPublish={onPublish}
    />,
  );
  return { onSave, onPublish };
}

// Draft board: starts with everyone unassigned; move by tapping a player then a team; publish
// stays disabled while blockers remain.
describe("TeamDraftBoard", () => {
  it("follows the V01.1 Team Balancer chrome (FEWF6): Pembagian tim heading and unpublished note", () => {
    setup();
    expect(screen.getByRole("heading", { level: 3, name: "Pembagian tim" })).toBeTruthy();
    const note = screen.getByRole("note");
    expect(note.textContent).toContain("Preview belum dipublikasikan");
    expect(note.textContent).toContain("Menyimpan draft tidak mengunci atau menerbitkan tim.");
  });

  it("starts with an unassigned pool and moves a player into a team", () => {
    const { onSave } = setup();
    expect(screen.getByText("4 pemain eligible belum masuk team.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Ari/ }));
    fireEvent.click(screen.getByRole("button", { name: "Pindahkan ke Team 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Simpan draft" }));
    expect(onSave).toHaveBeenCalledWith([
      { teamIndex: 1, playerIds: ["a"] },
      { teamIndex: 2, playerIds: [] },
    ]);
  });

  it("auto-balances from the server preview and publishes once captains are set", () => {
    const { onPublish } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Auto Balance" }));
    const publish = screen.getByRole("button", { name: "Publikasikan team" });
    expect(publish.hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Jadikan Ari kapten" }));
    fireEvent.click(screen.getByRole("button", { name: "Jadikan Caca kapten" }));
    expect(publish.hasAttribute("disabled")).toBe(false);
    fireEvent.click(publish);
    expect(onPublish).toHaveBeenCalledTimes(1);
  });
});
