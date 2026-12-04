// @vitest-environment happy-dom
import type { ComponentType, ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type FixtureStage = {
  _id: string;
  order: number;
  name: string;
  type: string;
  status: string;
  config: string;
};
type FixtureTournamentRow = {
  _id: string;
  name: string;
  status: string;
  participantMode: string;
  participantCount: number;
  currentStage?: FixtureStage;
};
type FixtureMatch = {
  _id: string;
  matchKey: string;
  stageId?: string;
  round: number;
  matchNumber: number;
  participantAId?: string;
  participantBId?: string;
  scoreA?: number;
  scoreB?: number;
  status: string;
  winnerParticipantId?: string;
  nextMatchKey?: string;
  nextSlot?: string;
  loserNextMatchKey?: string;
  loserNextSlot?: string;
  group?: string;
  scoreCapability?: { canEditScore: boolean; canCorrectScore: boolean };
};
type FixtureIdentity = {
  key: string;
  name: string;
  code: string;
  accent: string;
  logoSrc: string;
};
type FixtureParticipant = {
  _id: string;
  participantId?: string;
  displayName: string;
  teamIdentity?: FixtureIdentity;
};
type FixtureDetail = {
  tournament: { _id: string; revision: number };
  stages: FixtureStage[];
  participants: FixtureParticipant[];
  standings: Array<Record<string, string | number>>;
  matches: FixtureMatch[];
};
type FixturePublishedBracket = {
  participants: FixtureParticipant[];
  matches: FixtureMatch[];
};

const harness = vi.hoisted(() => ({
  rows: [] as FixtureTournamentRow[],
  details: {} as Record<string, FixtureDetail>,
  brackets: {} as Record<string, FixturePublishedBracket>,
  queries: vi.fn(),
  preview: vi.fn(),
  apply: vi.fn(),
  publish: vi.fn(),
  start: vi.fn(),
  transition: vi.fn(),
  success: vi.fn(),
  board: vi.fn(),
  access: undefined as { role: string; status: string; permissions: string[] } | null | undefined,
}));
vi.mock("@/lib/admin-auth", () => ({ getAdminToken: () => "bracket-admin-token" }));
vi.mock("@/lib/admin-session-lifecycle", () => ({
  useAdminSessionLifecycle: () => ({ token: "bracket-admin-token" }),
}));
vi.mock("@/components/admin/AdminNav", () => ({
  AdminShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/admin/AdminLoginGate", () => ({ AdminLoginGate: () => null }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));
vi.mock("convex/react", () => ({
  useQuery: (reference: unknown, args: unknown) => {
    const name = getFunctionName(reference as never);
    harness.queries(name, args);
    if (args === "skip") return undefined;
    const queryArgs = (typeof args === "object" && args !== null ? args : {}) as {
      tournamentId?: string;
      stageId?: string;
    };
    if (name === "auth:getCurrentAdminAccess") return harness.access;
    if (name === "tournaments:list") return harness.rows;
    if (name === "rooms:listRooms")
      return [
        {
          _id: "r-a",
          roomCode: "legacy-alpha",
          title: "Legacy Alpha",
          status: "open",
          createdAt: 1,
        },
      ];
    if (name === "tournaments:getAdmin") return harness.details[queryArgs.tournamentId ?? ""];
    if (name === "tournaments:getPublishedBracket")
      return harness.brackets[queryArgs.stageId ?? ""];
    throw new Error(`Unexpected query ${name}`);
  },
}));
vi.mock("@/lib/tournaments", () => ({
  previewTournamentStage: harness.preview,
  applyTournamentStage: harness.apply,
  publishTournamentStage: harness.publish,
  startTournamentStage: harness.start,
  transitionTournament: harness.transition,
}));
vi.mock("sonner", () => ({ toast: { success: harness.success } }));
vi.mock("@/components/bracket/BracketBoardView", () => ({
  BracketBoardView: (props: unknown) => {
    harness.board(props);
    return <div>Board fixture</div>;
  },
}));
vi.mock("@/components/ui/team-badge", () => ({
  TeamLogo: ({ team }: { team?: { logoSrc?: string } }) => (
    <span data-logo={team?.logoSrc ?? ""}>Logo</span>
  ),
}));
vi.mock("@/components/ui/soft-select", () => ({
  SoftSelect: ({
    value,
    onValueChange,
    children,
  }: {
    value: string;
    onValueChange: (value: string) => void;
    children: ReactNode;
  }) => (
    <select
      aria-label="Sumber Bracket"
      value={value}
      onChange={(event) => onValueChange(event.target.value)}
    >
      {children}
    </select>
  ),
  SoftSelectItem: ({ value, children }: { value: string; children: ReactNode }) => (
    <option value={value}>{children}</option>
  ),
}));

import { Route } from "@/routes/admin_.bracket-match";
const Page = Route.options.component as ComponentType;
const identity = { key: "alpha", name: "Alpha", code: "ALP", accent: "red", logoSrc: "/alpha.svg" };
function stage(
  id = "s-a",
  status = "configured",
  type = "single_elimination",
  order = 1,
): FixtureStage {
  return {
    _id: id,
    order,
    name: order === 1 ? "Opening" : "Final",
    type,
    status,
    config: '{"bestOf":3,"groupCount":1,"topN":2}',
  };
}
function setup(status = "configured", mode = "individual", type = "single_elimination") {
  const opening = stage("s-a", status, type);
  harness.rows = [
    {
      _id: "t-a",
      name: "Tournament Alpha",
      status: "draft",
      participantMode: mode,
      participantCount: 4,
      currentStage: opening,
    },
  ];
  harness.details = {
    "t-a": {
      tournament: { _id: "t-a", revision: 11 },
      stages: [opening],
      participants: [],
      standings: [],
      matches: [
        {
          _id: "m-a",
          matchKey: "opening",
          round: 1,
          matchNumber: 1,
          status: "finished",
          scoreCapability: { canEditScore: false, canCorrectScore: true },
        },
      ],
    },
  };
  harness.brackets = {
    "s-a": {
      participants: [
        { _id: "p-a", participantId: "p-a", displayName: "Alpha", teamIdentity: identity },
        { _id: "p-b", participantId: "p-b", displayName: "Beta" },
      ],
      matches: [
        {
          _id: "m-a",
          matchKey: "opening",
          stageId: "s-a",
          round: 1,
          matchNumber: 1,
          participantAId: "p-a",
          participantBId: "p-b",
          scoreA: 2,
          scoreB: 1,
          status: "finished",
          winnerParticipantId: "p-a",
          nextMatchKey: "final",
          nextSlot: "A",
          loserNextMatchKey: "final",
          loserNextSlot: "B",
        },
        {
          _id: "m-b",
          matchKey: "final",
          stageId: "s-a",
          round: 2,
          matchNumber: 1,
          participantAId: "p-a",
          participantBId: "p-b",
          status: "pending",
        },
      ],
    },
  };
}
function preview() {
  return {
    revision: 11,
    previewToken: "preview-a",
    participantCount: 4,
    matches: [{}, {}],
    byeCount: 1,
    warnings: ["preview-marker-a"],
  };
}
function selectAlpha() {
  fireEvent.click(screen.getByRole("button", { name: /^Tournament Alpha/ }));
}
function source(value: string) {
  fireEvent.change(screen.getByRole("combobox", { name: "Sumber Bracket" }), { target: { value } });
}
async function tick(time = 300) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(time);
  });
}
async function settle() {
  await act(async () => {
    await Promise.resolve();
  });
}
beforeEach(() => {
  vi.useFakeTimers();
  setup();
  harness.access = { role: "superadmin", status: "active", permissions: [] };
  harness.queries.mockClear();
  harness.board.mockClear();
  harness.success.mockReset();
  harness.preview.mockReset().mockResolvedValue(preview());
  for (const mock of [harness.apply, harness.publish, harness.start, harness.transition])
    mock.mockReset().mockResolvedValue({ ok: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Canonical tournament bracket lifetimes", () => {
  it.each([
    undefined,
    null,
    { role: "admin", status: "active", permissions: ["hermes_ops"] },
    { role: "admin", status: "pending", permissions: ["bracket_match"] },
    { role: "admin", status: "disabled", permissions: ["bracket_match"] },
  ])("does not mount domain subscriptions before granted access %j", (access) => {
    harness.access = access;
    render(<Page />);
    expect(
      harness.queries.mock.calls.filter(([name]) => name !== "auth:getCurrentAdminAccess"),
    ).toEqual([]);
  });
  it("retains selection through granted refresh and resets only after revocation", async () => {
    harness.access = { role: "admin", status: "active", permissions: ["bracket_match"] };
    const view = render(<Page />);
    selectAlpha();
    await tick();
    harness.access = { role: "admin", status: "active", permissions: ["bracket_match"] };
    view.rerender(<Page />);
    expect(screen.getByText("⚠ preview-marker-a")).not.toBeNull();
    harness.access = { role: "admin", status: "disabled", permissions: ["bracket_match"] };
    harness.queries.mockClear();
    view.rerender(<Page />);
    expect(screen.queryByText("⚠ preview-marker-a")).toBeNull();
    expect(
      harness.queries.mock.calls.filter(([name]) => name !== "auth:getCurrentAdminAccess"),
    ).toEqual([]);
    harness.access = { role: "admin", status: "active", permissions: ["bracket_match"] };
    view.rerender(<Page />);
    expect(screen.queryByText("⚠ preview-marker-a")).toBeNull();
    expect(harness.queries).toHaveBeenCalledWith("tournaments:getAdmin", "skip");
  });
  it("opens read-only and debounces preview with canonical selected IDs", async () => {
    render(<Page />);
    expect(harness.queries).toHaveBeenCalledWith("tournaments:getAdmin", "skip");
    expect(harness.queries).toHaveBeenCalledWith("tournaments:getPublishedBracket", "skip");
    selectAlpha();
    expect(harness.queries).toHaveBeenCalledWith("tournaments:getAdmin", {
      adminToken: "bracket-admin-token",
      tournamentId: "t-a",
    });
    expect(harness.queries).toHaveBeenCalledWith("tournaments:getPublishedBracket", {
      tournamentId: "t-a",
      stageId: "s-a",
    });
    await tick(299);
    expect(harness.preview).not.toHaveBeenCalled();
    await tick(1);
    expect(harness.preview).toHaveBeenCalledExactlyOnceWith({
      tournamentId: "t-a",
      stageId: "s-a",
      expectedRevision: 11,
    });
    expect(screen.getByText("⚠ preview-marker-a")).not.toBeNull();
    for (const mock of [harness.apply, harness.publish, harness.start])
      expect(mock).not.toHaveBeenCalled();
  });

  it("cancels pending preview and clears opposite source selections", async () => {
    render(<Page />);
    selectAlpha();
    await tick(299);
    source("legacy");
    await tick(1);
    expect(harness.preview).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Bracket Legacy · Legacy Alpha/ }));
    expect(screen.getByRole("link", { name: /Buka Legacy Bracket/ })).not.toBeNull();
    source("tournament");
    expect(screen.queryByText("⚠ preview-marker-a")).toBeNull();
    expect(harness.queries).toHaveBeenLastCalledWith("tournaments:getAdmin", "skip");
    source("legacy");
    expect(screen.queryByRole("link", { name: /Buka Legacy Bracket/ })).toBeNull();
  });

  it("ignores in-flight automatic preview after its panel unmounts", async () => {
    let resolve!: (value: unknown) => void;
    harness.preview.mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    render(<Page />);
    selectAlpha();
    await tick();
    source("legacy");
    await act(async () => {
      resolve(preview());
    });
    source("tournament");
    expect(screen.queryByText("⚠ preview-marker-a")).toBeNull();
    expect(harness.apply).not.toHaveBeenCalled();
  });

  it("contains preview failure locally and retries through Refresh Preview", async () => {
    harness.preview.mockRejectedValueOnce({ data: "Preview gagal." });
    render(<Page />);
    selectAlpha();
    await tick();
    expect(screen.getAllByText("Preview gagal.").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Refresh Preview" }));
    await settle();
    expect(harness.preview).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Preview gagal.")).toBeNull();
    expect(screen.getByText("⚠ preview-marker-a")).not.toBeNull();
    expect(harness.apply).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    "uses preview revision/token and preserves failure admission (reject=%s)",
    async (reject) => {
      let resolve!: (value: unknown) => void, fail!: (value: unknown) => void;
      harness.apply.mockImplementation(
        () =>
          new Promise((done, error) => {
            resolve = done;
            fail = error;
          }),
      );
      render(<Page />);
      selectAlpha();
      await tick();
      fireEvent.click(screen.getByRole("button", { name: "Generate Struktur" }));
      fireEvent.click(screen.getByRole("button", { name: "Ya, Generate" }));
      await settle();
      expect(harness.apply).toHaveBeenCalledExactlyOnceWith({
        tournamentId: "t-a",
        stageId: "s-a",
        expectedRevision: 11,
        previewToken: "preview-a",
      });
      expect(
        (screen.getByRole("button", { name: "Generate Struktur" }) as HTMLButtonElement).disabled,
      ).toBe(true);
      await act(async () => {
        if (reject) fail({ data: "Revision berubah." });
        else resolve({ ok: true });
      });
      if (reject) {
        expect(screen.getAllByText("Revision berubah.").length).toBeGreaterThan(0);
        expect(screen.getByText("⚠ preview-marker-a")).not.toBeNull();
        expect(
          (screen.getByRole("button", { name: "Generate Struktur" }) as HTMLButtonElement).disabled,
        ).toBe(false);
        expect(harness.success).not.toHaveBeenCalled();
      } else {
        expect(screen.queryByText("⚠ preview-marker-a")).toBeNull();
        expect(harness.success).toHaveBeenCalledWith("Stage berhasil digenerate.");
      }
    },
  );

  it("keeps errors across tournament selection and clears them on explicit stage switch", async () => {
    setup("ready");
    const beta = {
      ...harness.rows[0]!,
      _id: "t-b",
      name: "Tournament Beta",
      currentStage: stage("s-b", "ready"),
    };
    harness.rows.push(beta);
    harness.details["t-b"] = {
      tournament: { _id: "t-b", revision: 12 },
      stages: [beta.currentStage!, stage("s-final", "ready", "single_elimination", 2)],
      participants: [],
      standings: [],
      matches: [],
    };
    harness.brackets["s-b"] = harness.brackets["s-a"];
    harness.publish.mockRejectedValue({ data: "Publish ditolak." });
    render(<Page />);
    selectAlpha();
    fireEvent.click(screen.getByRole("button", { name: "Publish Saja" }));
    fireEvent.click(screen.getByRole("button", { name: "Ya, Lanjutkan" }));
    await settle();
    expect(screen.getByText("Publish ditolak.")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Tournament Beta/ }));
    expect(screen.getByText("Publish ditolak.")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Stage 2: Final" }));
    expect(screen.queryByText("Publish ditolak.")).toBeNull();
    expect(harness.start).not.toHaveBeenCalled();
  });

  it.each(["publishOnly", "activate"])(
    "preserves %s publication and activation recovery",
    async (mode) => {
      setup("ready");
      harness.start.mockRejectedValue({ data: "Belum ongoing." });
      const view = render(<Page />);
      selectAlpha();
      fireEvent.click(
        screen.getByRole("button", {
          name: mode === "activate" ? "Publish & Aktifkan" : "Publish Saja",
        }),
      );
      fireEvent.click(screen.getByRole("button", { name: "Ya, Lanjutkan" }));
      await settle();
      expect(harness.publish).toHaveBeenCalledExactlyOnceWith("t-a", "s-a", 11);
      if (mode === "publishOnly") expect(harness.start).not.toHaveBeenCalled();
      else {
        expect(harness.start).toHaveBeenCalledExactlyOnceWith("t-a", "s-a");
        expect(harness.success).toHaveBeenCalledWith(
          "Stage berhasil dipublikasikan. Aktifkan Stage untuk memulai pertandingan.",
        );
        harness.details["t-a"].stages = [stage("s-a", "published")];
        view.rerender(<Page />);
        harness.start.mockResolvedValue({ ok: true });
        fireEvent.click(screen.getByRole("button", { name: "Aktifkan Stage" }));
        await settle();
        expect(harness.start).toHaveBeenCalledTimes(2);
        expect(harness.publish).toHaveBeenCalledTimes(1);
      }
    },
  );

  it("starts the published first stage through authorized tournament transitions", async () => {
    setup("published");
    harness.details["t-a"].tournament = { _id: "t-a", revision: 11, status: "registration_closed" } as never;
    harness.access = { role: "superadmin", status: "active", permissions: [] };
    render(<Page />);
    selectAlpha();
    fireEvent.click(screen.getByRole("button", { name: "Aktifkan Stage" }));
    await settle();
    expect(harness.transition.mock.calls).toEqual([["t-a", "mark_ready"], ["t-a", "start", false]]);
    expect(harness.start).not.toHaveBeenCalled();
  });
  it("does not offer tournament start to a bracket-only Admin", () => {
    setup("published");
    harness.details["t-a"].tournament = { _id: "t-a", revision: 11, status: "registration_closed" } as never;
    harness.access = { role: "admin", status: "active", permissions: ["bracket_match"] };
    render(<Page />);
    selectAlpha();
    expect((screen.getByRole("button", { name: "Aktifkan Stage" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it.each(["individual", "team"])(
    "bridges %s active elimination projection with a canonical result editor action",
    (mode) => {
      setup("active", mode);
      render(<Page />);
      selectAlpha();
      const props = harness.board.mock.lastCall?.[0];
      expect(props).toMatchObject({ mode: "admin", entryType: mode });
      expect(props.onEditMatch).toEqual(expect.any(Function));
      expect(props.canEditMatch(props.matches[0]._id)).toBe(true);
      expect(props.matches[0]).toMatchObject({
        teamAName: "Alpha",
        teamBName: "Beta",
        teamAIdentity: identity,
        winnerTeamName: "Alpha",
        loserTeamName: "Beta",
        nextMatchId: "m-b",
        nextSlot: "A",
        loserNextMatchId: "m-b",
        loserNextSlot: "B",
      });
      expect(
        (props.players as Array<{ nickname: string }>).map((player) => player.nickname),
      ).toEqual(["Alpha", "Beta"]);
      expect(screen.queryByRole("button", { name: "Generate Struktur" })).toBeNull();
    },
  );

  it.each(["individual", "team"])(
    "projects %s round-robin schedule and only selected-stage standings",
    (mode) => {
      setup("active", mode, "round_robin");
      harness.details["t-a"].standings = [
        {
          stageId: "s-a",
          group: "A",
          participantId: "p-a",
          displayName: "Visible Standing",
          rank: 1,
          played: 1,
          wins: 1,
          losses: 0,
          points: 3,
          scoreDiff: 1,
        },
        { stageId: "elsewhere", displayName: "Other Stage Standing" },
      ];
      harness.brackets["s-a"].matches = [
        { ...harness.brackets["s-a"].matches[0]!, group: "B", round: 2, matchNumber: 2 },
        { ...harness.brackets["s-a"].matches[1]!, group: "A", round: 1, matchNumber: 1 },
      ];
      render(<Page />);
      selectAlpha();
      expect(within(screen.getByRole("table")).getByText("Visible Standing")).not.toBeNull();
      expect(
        within(screen.getByRole("list", { name: "Mobile standings" })).getByText(
          "Visible Standing",
        ),
      ).not.toBeNull();
      expect(screen.queryByText("Other Stage Standing")).toBeNull();
      expect(
        [...document.querySelectorAll("article > p:first-child")].map((node) => node.textContent),
      ).toEqual(["Group A · R1 M1", "Group B · R2 M2"]);
      expect(document.querySelectorAll('article [data-logo="/alpha.svg"]').length).toBe(
        mode === "team" ? 2 : 0,
      );
      expect(document.querySelectorAll('table [data-logo="/alpha.svg"]').length).toBe(
        mode === "team" ? 1 : 0,
      );
      expect(harness.board).not.toHaveBeenCalled();
    },
  );

  it("preserves both existing ready round-robin operational warnings", () => {
    setup("ready", "individual", "round_robin");
    const match = harness.brackets["s-a"].matches[0]!;
    harness.brackets["s-a"].matches = Array.from({ length: 400 }, (_, i) => ({
      ...match,
      _id: `m-${i}`,
      matchNumber: i + 1,
    }));
    render(<Page />);
    selectAlpha();
    expect(screen.getAllByText("Peringatan: jumlah pertandingan sangat besar")).toHaveLength(2);
    expect(harness.apply).not.toHaveBeenCalled();
  });
});
