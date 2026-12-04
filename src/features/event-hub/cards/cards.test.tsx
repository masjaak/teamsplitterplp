// @vitest-environment happy-dom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { TournamentParticipantProjection } from "@/lib/tournament-bridge";
import { EventCard } from "./EventCard";
import { MatchCard } from "./MatchCard";
import { PlayerCard } from "./PlayerCard";
import { SquadCard } from "./SquadCard";

afterEach(cleanup);

const field = (label: string) => screen.getByText(label).nextElementSibling?.textContent;

describe("PlayerCard", () => {
  it("shows identity, status, team, role, captain flag, next match, progress and result", () => {
    render(
      <PlayerCard
        name="Nick Kopi"
        status="Anggota team"
        teamName="Tim Kopi"
        role="Mid"
        captain
        nextMatch="vs Teh · Sabtu, 7 Jun · 21.00 WIB"
        progress={{ played: 3, wins: 2, losses: 1 }}
        finalResult="Juara"
      />,
    );
    expect(screen.getByRole("heading", { name: "Nick Kopi" })).toBeTruthy();
    expect(screen.getByText("Kapten")).toBeTruthy();
    expect(field("Status")).toBe("Anggota team");
    expect(field("Team")).toBe("Tim Kopi");
    expect(field("Role")).toBe("Mid");
    expect(field("Match berikutnya")).toBe("vs Teh · Sabtu, 7 Jun · 21.00 WIB");
    expect(field("Progres")).toBe("3 main · 2 menang · 1 kalah");
    expect(field("Hasil akhir")).toBe("Juara");
  });

  it("marks substitutes and omits fields that have no data", () => {
    render(<PlayerCard name="Cadangan" status="Pemain Cadangan" substitute />);
    expect(screen.getByText("Cadangan", { selector: ".plp-m-chip" })).toBeTruthy();
    expect(screen.queryByText("Team")).toBeNull();
    expect(screen.queryByText("Match berikutnya")).toBeNull();
    expect(screen.queryByText("Hasil akhir")).toBeNull();
  });
});

describe("SquadCard", () => {
  it("renders the full my-squad view", () => {
    render(
      <SquadCard
        name="Kopi Susu"
        logoUrl="/logo.png"
        picName="Kapten Kopi"
        players={["A", "B"]}
        substitutes={["C"]}
        invitationStatus="2 dari 3 menerima"
        participation="Pemain Utama"
        approvalStatus="Disetujui"
        group="A"
        standing="Peringkat 1 · 3 poin"
        nextMatch="vs Teh"
        qualification="Lolos ke babak berikutnya"
        finalResult="Juara"
        isMine
      />,
    );
    expect(screen.getByRole("heading", { name: "Kopi Susu" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Logo Kopi Susu" })).toBeTruthy();
    expect(screen.getByText("Tim Kamu")).toBeTruthy();
    expect(field("PIC")).toBe("Kapten Kopi");
    const main = screen.getByRole("list", { name: "Pemain Utama" });
    expect(
      within(main)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["A", "B"]);
    const subs = screen.getByRole("list", { name: "Pemain Cadangan" });
    expect(
      within(subs)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["C"]);
    expect(field("Undangan")).toBe("2 dari 3 menerima");
    expect(field("Peran kamu")).toBe("Pemain Utama");
    expect(field("Persetujuan")).toBe("Disetujui");
    expect(field("Group")).toBe("A");
    expect(field("Klasemen")).toBe("Peringkat 1 · 3 poin");
    expect(field("Match berikutnya")).toBe("vs Teh");
    expect(field("Kualifikasi")).toBe("Lolos ke babak berikutnya");
    expect(field("Hasil akhir")).toBe("Juara");
  });

  it("renders a published roster without personal fields and falls back to initials", () => {
    render(
      <SquadCard name="Teh Manis" logoUrl={null} picName="PIC" players={["A"]} substitutes={[]} />,
    );
    expect(screen.queryByText("Tim Kamu")).toBeNull();
    expect(screen.queryByText("Peran kamu")).toBeNull();
    expect(screen.queryByRole("list", { name: "Pemain Cadangan" })).toBeNull();
    expect(screen.getByRole("img", { name: "Logo Teh Manis" }).textContent).toBe("TE");
  });
});

describe("MatchCard", () => {
  const participants = new Map<string, TournamentParticipantProjection>([
    ["a", { _id: "a", displayName: "Kopi", avatarUrl: "/kopi.png" }],
    ["b", { _id: "b", displayName: "Teh" }],
  ]);

  it("shows stage, group/round, teams, schedule, best-of, official score, status and winner", () => {
    render(
      <MatchCard
        match={{
          _id: "m",
          stageId: "s",
          matchKey: "k",
          group: "A",
          round: 2,
          matchNumber: 3,
          participantAId: "a",
          participantBId: "b",
          scoreA: 2,
          scoreB: 1,
          winnerParticipantId: "a",
          status: "finished",
          bestOf: 3,
          scheduledAt: Date.UTC(2026, 5, 6, 14),
        }}
        participants={participants}
        stageName="Group Stage"
        timezoneLabel="WIB"
        myParticipantId="b"
      />,
    );
    expect(screen.getByText("Group Stage · Group A · Round 2 · Match 3")).toBeTruthy();
    expect(screen.getByText("Kopi")).toBeTruthy();
    expect(screen.getByText("Teh")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Logo Kopi" })).toBeTruthy();
    expect(screen.getByText(/Sabtu, 6 Jun · 21.00 WIB/)).toBeTruthy();
    expect(screen.getByText("BO3")).toBeTruthy();
    expect(screen.getByLabelText("Skor Kopi").textContent).toBe("2");
    expect(screen.getByLabelText("Skor Teh").textContent).toBe("1");
    expect(screen.getByText("Selesai")).toBeTruthy();
    expect(screen.getByText("Pemenang: Kopi")).toBeTruthy();
    expect(screen.getByText("Tim Kamu")).toBeTruthy();
  });

  it("hides unofficial scores, shows TBD and unscheduled state", () => {
    render(
      <MatchCard
        match={{
          _id: "m",
          stageId: "s",
          matchKey: "k",
          round: 1,
          matchNumber: 1,
          participantAId: "a",
          scoreA: 1,
          status: "scheduled",
        }}
        participants={participants}
        stageName="Playoff"
      />,
    );
    expect(screen.getByText("Playoff · Round 1 · Match 1")).toBeTruthy();
    expect(screen.getByText("TBD")).toBeTruthy();
    expect(screen.queryByLabelText("Skor Kopi")).toBeNull();
    expect(screen.getByText("Belum dijadwalkan")).toBeTruthy();
    expect(screen.getByText("Akan datang")).toBeTruthy();
    expect(screen.queryByText(/Pemenang/)).toBeNull();
  });
});

describe("EventCard", () => {
  it("shows artwork, info, schedule, mode, capacity, personal status and the action", () => {
    render(
      <EventCard
        title="Squad Clash"
        code="SQUADCLASH"
        artworkUrl="/banner.png"
        schedule="Sabtu, 7 Jun 2026 · 20.00 WIB"
        deadline="Jumat, 6 Jun 2026 · 23.00 WIB"
        registrationMode="Squad"
        capacity="3 dari 8 squad disetujui"
        statusChip="Open"
        personalStatus="Squad kamu menunggu konfirmasi pemain."
        action={{ kind: "manage_squad", label: "Kelola squad", href: "#event-registration" }}
      />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Squad Clash" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Banner Squad Clash" })).toBeTruthy();
    expect(screen.getByText("Room SQUADCLASH")).toBeTruthy();
    expect(field("Jadwal")).toBe("Sabtu, 7 Jun 2026 · 20.00 WIB");
    expect(field("Batas pendaftaran")).toBe("Jumat, 6 Jun 2026 · 23.00 WIB");
    expect(field("Mode pendaftaran")).toBe("Squad");
    expect(field("Kapasitas")).toBe("3 dari 8 squad disetujui");
    expect(screen.getByText("Squad kamu menunggu konfirmasi pemain.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Kelola squad" }).getAttribute("href")).toBe(
      "#event-registration",
    );
  });

  it("renders without artwork or action", () => {
    render(
      <EventCard
        title="Mabar"
        code="R1"
        schedule="20.00 WIB"
        registrationMode="Mabar"
        capacity="1 dari 10 slot terisi"
        action={null}
      />,
    );
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByText("Batas pendaftaran")).toBeNull();
  });
});

describe("MatchCard broadcast label", () => {
  const base = {
    _id: "m",
    stageId: "s",
    matchKey: "M1",
    round: 1,
    matchNumber: 1,
    status: "scheduled",
    bestOf: 1,
    scheduledAt: Date.parse("2026-12-03T14:00:00Z"),
  };
  it.each([
    ["live", "Livestream"],
    ["off_stream", "Off-stream"],
    ["unassigned", "Siaran belum ditentukan"],
  ] as const)("shows %s", (broadcast, label) => {
    render(<MatchCard match={{ ...base, broadcast }} participants={new Map()} stageName="Grup" />);
    expect(screen.getByText(label)).toBeTruthy();
  });
  it("shows nothing for finished or unscheduled matches", () => {
    render(<MatchCard match={base} participants={new Map()} stageName="Grup" />);
    expect(screen.queryByText(/stream|Siaran/i)).toBeNull();
  });
  it("frames only the selected unfinished broadcast match without claiming a finished match is live", () => {
    const { rerender } = render(<MatchCard match={{ ...base, broadcast: "live" }} participants={new Map()} stageName="Grup" />);
    expect(screen.getByRole("article").className).toContain("plp-m-hub-broadcast");
    expect(screen.getByText("LIVE")).toBeTruthy();
    rerender(<MatchCard match={{ ...base, broadcast: "off_stream" }} participants={new Map()} stageName="Grup" />);
    expect(screen.getByRole("article").className).not.toContain("plp-m-hub-broadcast");
    expect(screen.queryByText("LIVE")).toBeNull();
    rerender(<MatchCard match={{ ...base, broadcast: "live", status: "finished" }} participants={new Map()} stageName="Grup" />);
    expect(screen.getByRole("article").className).not.toContain("plp-m-hub-broadcast");
    expect(screen.queryByText("LIVE")).toBeNull();
  });
});
