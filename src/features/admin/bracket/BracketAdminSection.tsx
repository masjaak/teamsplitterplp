import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { BracketBoardView } from "@/components/bracket/BracketBoardView";
import { DoubleElimBoard } from "@/components/bracket/DoubleElimBoard";
import { TeamLineupSheet } from "@/components/bracket/TeamLineupSheet";
import { TournamentBuilderPanel } from "@/components/bracket/TournamentBuilderPanel";
import { createBracketFromGeneratedTeams, formatBracketWhatsApp, groupByRound, resetBracket, roundLabel, setMatchTime, setMatchTimesBulk, type BracketMatchRow, type BracketRow, type RoundRobinStandingRow } from "@/lib/brackets";
import { getBrandedTeam } from "@/lib/branded-teams";
import { extractErrorMessage } from "@/lib/errors";
import { computeAutoSchedule, isoToLocalInput } from "@/lib/match-schedule";
import { getTournamentFormat, tournamentFormatLabel } from "@/lib/tournament-format";
import type { BracketAdminSectionProps } from "./types";
import { RoundRobinAdminView } from "./LegacyRoundRobinEditor";
import { DoubleElimEditor } from "./LegacyDoubleElimEditor";
import { BracketMatchCard } from "./LegacyBracketMatchCard";

function EmptyCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-6 soft-card border-dashed p-6 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

export function BracketAdminSection({
  roomCode,
  roomId,
  roomTitle,
  splitResult,
  brandedSelection,
  players,
  actorLabel,
  roomMatchAt,
  roomTz,
}: BracketAdminSectionProps) {
  // Reactive: bracket + matches via useQuery. Convex pushes updates
  // the moment any admin mutation lands (updateMatchResult,
  // resetMatchResult, setMatchMvp, etc.) — eliminates the prior
  // race where polling fetched data BEFORE the save committed and
  // its stale response clobbered the just-saved values.
  const board = useQuery(anyApi.brackets.getBracketBoard, roomCode ? { roomCode } : "skip") as
    | {
        bracket: BracketRow | null;
        matches: BracketMatchRow[];
        standings?: RoundRobinStandingRow[];
      }
    | undefined;
  const bracket = board?.bracket ?? null;
  const matches = board?.matches ?? [];
  const standings = board?.standings ?? [];
  // Auto-schedule controls (admin): bulk-fill date+time for every match,
  // then fine-tune any match manually on its card.
  const [schedStart, setSchedStart] = useState("");
  const [schedParallel, setSchedParallel] = useState(2);
  const [schedBusy, setSchedBusy] = useState(false);
  // Schedule mode toggle. "auto" runs the formula across every match in
  // one click + cascades downstream times after each result save;
  // "manual" hides the auto controls so admin sets times per match via
  // each card's calendar input — useful when the tournament spans
  // uneven days, custom breaks, or reschedules after a result is in.
  //
  // Persisted in localStorage per-room so once admin picks "manual",
  // those manually-set times don't get clobbered by an autoSchedule
  // run on the next session/tab. Default = "manual" so brand-new
  // brackets don't auto-overwrite times the moment admin saves a
  // result before they've explicitly opted into Auto mode.
  const scheduleModeStorageKey = `plp-schedule-mode-${roomCode}`;
  const [scheduleMode, setScheduleModeState] = useState<"auto" | "manual">(() => {
    if (typeof window === "undefined") return "manual";
    try {
      const v = window.localStorage.getItem(scheduleModeStorageKey);
      return v === "auto" || v === "manual" ? v : "manual";
    } catch {
      return "manual";
    }
  });
  const setScheduleMode = (next: "auto" | "manual") => {
    setScheduleModeState(next);
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(scheduleModeStorageKey, next);
    } catch {
      // localStorage disabled / quota — non-blocking, mode just won't
      // survive reload but in-memory still works.
    }
  };
  // Selected team for the bottom-sheet roster preview. Tap a team row
  // in the Bracket Board → opens TeamLineupSheet with that team's
  // mains + reserves. Mobile-first; gracefully scales to desktop.
  const [lineupTeam, setLineupTeam] = useState<string | null>(null);
  useEffect(() => {
    setSchedStart((s) => s || isoToLocalInput(roomMatchAt, roomTz));
  }, [roomMatchAt, roomTz]);
  const autoSchedule = async () => {
    if (!schedStart) {
      toast.error("Isi tanggal & jam mulai dulu.");
      return;
    }
    const items = computeAutoSchedule(
      matches,
      {
        startLocal: schedStart,
        parallelPerSlot: schedParallel,
        slotGapMinutes: 30,
      },
      roomTz,
    );
    if (items.length === 0) {
      toast.error("Belum ada match buat dijadwalin.");
      return;
    }
    setSchedBusy(true);
    try {
      await setMatchTimesBulk(items);
      toast.success(`Jadwal ${items.length} match diisi otomatis.`);
      reload();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal auto-jadwal."));
    } finally {
      setSchedBusy(false);
    }
  };
  // Schedule LOCK: finishing or resetting a match must NEVER change any
  // match's date/time — not the finished match, not the "next" match,
  // nothing. The schedule is owned entirely by the explicit "Auto
  // Jadwal" button (bulk compute over every match incl. placeholders)
  // and per-match manual edits. Match results never touch it.
  const autoRescheduleIfNeeded = () => {
    // intentionally no-op — schedule is locked against match results.
  };
  const loading = board === undefined;
  const [busy, setBusy] = useState(false);
  // Phase 8 — bracket creation controls.
  const [creationMode, setCreationMode] = useState<"random" | "manual">("random");
  const [seedOrder, setSeedOrder] = useState<string[]>([]);

  // No-op stub kept for compatibility with onChanged call sites.
  // Reactive useQuery handles the refresh automatically.
  async function reload() {
    // Tiny yield so any caller awaiting reload() doesn't return
    // synchronously (matches old async semantics).
    await Promise.resolve();
  }

  const teamNames = useMemo(() => {
    if (!splitResult) return [] as string[];
    // Use the random branded selection from the parent if available;
    // fall back to canonical pool position so older flows still work.
    return splitResult.teams.map((t) => {
      const branded = brandedSelection[t.index - 1];
      if (branded) return branded.name;
      return getBrandedTeam(t.index).name;
    });
  }, [splitResult, brandedSelection]);

  // Keep the manual seed order in sync with the generated team list.
  useEffect(() => {
    setSeedOrder(teamNames);
  }, [teamNames]);

  const dePow2 = (n: number) => n >= 4 && (n & (n - 1)) === 0;

  async function handleGenerate() {
    if (teamNames.length < 2) {
      toast.error("Split team dulu (minimal 2 team) sebelum generate bracket.");
      return;
    }
    if (!dePow2(teamNames.length)) {
      toast.error(
        "Bracket butuh 4, 8, 16, 32, atau 64 team. Untuk jumlah lain pakai Build Tournament di atas.",
      );
      return;
    }
    if (bracket && !confirm("Bracket lama akan dihapus. Lanjut buat bracket baru?")) {
      return;
    }
    // Manual seeding uses the admin-arranged order; random uses the
    // split output order (server seeds by array position either way).
    const orderedTeams =
      creationMode === "manual" && seedOrder.length === teamNames.length ? seedOrder : teamNames;
    setBusy(true);
    try {
      await createBracketFromGeneratedTeams({
        roomCode,
        title: `Bracket ${roomTitle}`,
        teamNames: orderedTeams,
        bracketMode: "double_elimination",
        tournamentFormat: "double_elimination",
        creationMode,
        replaceExisting: true,
      });
      toast.success("Bracket dibuat.");
      await reload();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal buat bracket."));
    } finally {
      setBusy(false);
    }
  }

  async function handleReset() {
    if (!confirm("Reset semua match dan hapus bracket ini?")) return;
    setBusy(true);
    try {
      await resetBracket(roomCode);
      toast.success("Bracket di-reset.");
      await reload();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal reset."));
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy() {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/room/${roomCode}/bracket`
        : `/room/${roomCode}/bracket`;
    const text = formatBracketWhatsApp(roomTitle, bracket, matches, url);
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Jadwal match dicopy.");
    } catch {
      toast.error("Gagal copy.");
    }
  }

  const grouped = useMemo(() => groupByRound(matches), [matches]);
  const totalRounds = matches.length === 0 ? 0 : Math.max(...grouped.keys());
  const tournamentFormat = getTournamentFormat(bracket);
  const isDE = tournamentFormat === "double_elimination";
  const isRoundRobin = tournamentFormat === "round_robin";
  const isDraftBuilder = bracket?.status === "Draft";
  // Editor (state value: "list") = full edit cards per round (default;
  // preserves existing edit muscle-memory). Bracket Board (state
  // value: "bracket") = read-only column-per-round overview.
  // Persisted in component state only — view choice doesn't need to
  // survive reloads.
  const [bracketView, setBracketView] = useState<"list" | "bracket">("list");

  return (
    <section className="mb-6">
      <h2 className="mb-3 text-lg font-semibold text-[var(--ink)]">
        Bracket Match
        {bracket && (
          <span className="ml-2 inline-flex items-center rounded-full border border-[var(--line-strong)] bg-[var(--surface)] px-2 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
            {tournamentFormatLabel(tournamentFormat)}
          </span>
        )}
      </h2>

      {/* Phase 8.1 — Tournament Builder: create empty structure + assign teams.
       *  Self-gates: create form when no bracket, assignment panel when Draft,
       *  renders nothing once the tournament is Active (existing editor takes over). */}
      <TournamentBuilderPanel
        roomCode={roomCode}
        roomTitle={roomTitle}
        bracket={bracket}
        matches={matches}
        players={players}
        brandedTeamNames={teamNames}
        onChanged={reload}
      />

      {bracket && (
        <div className="mb-3 rounded-[10px] border border-[var(--line)] bg-[var(--surface-frame)] px-3 py-2 text-xs text-[var(--ink-secondary)]">
          Format tidak bisa diganti setelah bracket dibuat. Reset bracket dulu kalau memang mau
          ubah format.
        </div>
      )}

      {/* Creation controls — DEPRECATED. The Phase 8.1 Tournament
       *  Builder above (CreatePanel + AssignmentPanel) is now the
       *  canonical "no bracket yet" path. The old legacy block below
       *  surfaced double-elim seeding controls when a Split Team had
       *  produced a team list; it duplicated functionality and made
       *  admin unsure which button to press. Kept as a comment for
       *  history. The `handleGenerate` mutation itself is still
       *  invoked by the "Buat Ulang Bracket" button below for
       *  rebuilding an existing Active/Finished bracket. */}
      {/* Legacy block intentionally removed — see Tournament Builder above. */}

      <div className={"mb-3 flex-wrap gap-2 " + (isDraftBuilder ? "hidden" : "flex")}>
        {bracket && (
          <button
            type="button"
            onClick={handleGenerate}
            disabled={busy || teamNames.length < 2}
            className="soft-button-secondary !border-amber-500/40 !bg-amber-500/10 !text-amber-800 hover:!bg-amber-500/20"
            title="Buat ulang bracket dari hasil split team (overwrite bracket lama)"
          >
            Buat Ulang Bracket
          </button>
        )}
        <button
          type="button"
          onClick={handleCopy}
          disabled={busy || !bracket}
          className="soft-button-secondary"
        >
          Copy Jadwal Match
        </button>
        <button
          type="button"
          onClick={handleReset}
          disabled={busy || !bracket}
          className="soft-button-secondary"
        >
          Reset Bracket
        </button>
      </div>

      {/* View toggle. Two-button pill — NOT a native <select>.
       *  Tabs: [Editor] (form cards, default; preserves admin's
       *  existing edit muscle-memory) and [Bracket Board]
       *  (read-only visual overview).
       */}
      {bracket && bracket.status !== "Draft" && matches.length > 0 && !isRoundRobin && (
        <div
          role="tablist"
          aria-label="Tampilan bracket"
          className="mb-3 inline-flex rounded-full border border-[color:var(--line-strong)] bg-[var(--surface)] p-0.5 text-xs font-semibold"
        >
          <button
            role="tab"
            type="button"
            aria-selected={bracketView === "list"}
            onClick={() => setBracketView("list")}
            className={
              "rounded-full px-3 py-1 transition-colors " +
              (bracketView === "list"
                ? "bg-[var(--surface-frame)] text-[var(--ink)]"
                : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]")
            }
          >
            Editor
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={bracketView === "bracket"}
            onClick={() => setBracketView("bracket")}
            className={
              "rounded-full px-3 py-1 transition-colors " +
              (bracketView === "bracket"
                ? "bg-[var(--surface-frame)] text-[var(--ink)]"
                : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]")
            }
          >
            Bracket Board
          </button>
        </div>
      )}

      {loading ? (
        <EmptyCard>Memuat bracket...</EmptyCard>
      ) : !bracket ? (
        <EmptyCard>
          {teamNames.length < 2
            ? "Split team dulu, lalu klik Generate Match untuk buat bracket."
            : "Belum ada bracket. Klik Generate Match untuk buat dari hasil split team."}
        </EmptyCard>
      ) : bracket.status === "Draft" ? null : (
        <div className="space-y-4">
          {matches.length > 0 && (
            <div className="soft-card !p-3 space-y-3">
              {/* Mode toggle: Auto fills the whole bracket from a formula;
               *  Manual hides the auto controls so admin sets time per
               *  match via each card's calendar input. */}
              <div
                role="tablist"
                aria-label="Mode penjadwalan"
                className="inline-flex rounded-full border border-[color:var(--line-strong)] bg-[var(--surface)] p-0.5 text-xs font-semibold"
              >
                <button
                  role="tab"
                  type="button"
                  aria-selected={scheduleMode === "auto"}
                  onClick={() => setScheduleMode("auto")}
                  className={
                    "rounded-full px-3 py-1 transition-colors " +
                    (scheduleMode === "auto"
                      ? "bg-[var(--surface-frame)] text-[var(--ink)]"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]")
                  }
                >
                  Auto Jadwal
                </button>
                <button
                  role="tab"
                  type="button"
                  aria-selected={scheduleMode === "manual"}
                  onClick={() => setScheduleMode("manual")}
                  className={
                    "rounded-full px-3 py-1 transition-colors " +
                    (scheduleMode === "manual"
                      ? "bg-[var(--surface-frame)] text-[var(--ink)]"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]")
                  }
                >
                  Set Manual
                </button>
              </div>

              {scheduleMode === "auto" ? (
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                      Mulai (hari 1)
                    </label>
                    <input
                      type="datetime-local"
                      value={schedStart}
                      onChange={(e) => setSchedStart(e.target.value)}
                      className="soft-input !py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                      Paralel/slot
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={schedParallel}
                      onChange={(e) => setSchedParallel(Number(e.target.value) || 1)}
                      className="soft-input !py-1.5 w-20 text-sm"
                    />
                  </div>
                  <button
                    onClick={autoSchedule}
                    disabled={schedBusy}
                    className="soft-button-secondary !bg-[var(--ink)] !text-white !border-[var(--ink)] hover:!bg-[var(--ink-secondary)] hover:!border-[var(--ink-secondary)]"
                  >
                    {schedBusy ? "Mengisi…" : "Isi Otomatis"}
                  </button>
                  <p className="w-full text-[11px] leading-relaxed text-[var(--ink-muted)]">
                    Tiap ronde = 1 hari, mulai jam yang sama (match paralel barengan, slot
                    berikutnya +30 menit). Winner Bracket dulu, lalu tiap ronde Lower Bracket di
                    hari sendiri jam sama, terus Grand Final. BYE di-skip. Bisa diubah per match di
                    kartunya.
                  </p>
                </div>
              ) : (
                <p className="text-[11px] leading-relaxed text-[var(--ink-muted)]">
                  Mode manual aktif — set tanggal &amp; jam tiap match langsung di kartu match-nya
                  (klik kalender di tiap kartu). Berguna kalau jadwal turnamen lu ada hari kosong,
                  jam break, atau reschedule pas hasil match udah masuk.
                </p>
              )}
            </div>
          )}
          {bracket.status === "Finished" && bracket.championTeamName && (
            <div className="soft-card bg-secondary/40 p-4">
              <div className="text-xs uppercase tracking-wide text-muted-foreground">Juara</div>
              <div className="mt-1 text-lg font-semibold">{bracket.championTeamName}</div>
            </div>
          )}
          {isRoundRobin ? (
            <RoundRobinAdminView
              matches={matches}
              standings={standings}
              players={players}
              onChanged={reload}
              onResultChanged={autoRescheduleIfNeeded}
              roomId={roomId}
              actorLabel={actorLabel}
            />
          ) : isDE ? (
            bracketView === "list" ? (
              <DoubleElimEditor
                matches={matches}
                players={players}
                onChanged={reload}
                onResultChanged={autoRescheduleIfNeeded}
                roomId={roomId}
                actorLabel={actorLabel}
              />
            ) : (
              <DoubleElimBoard
                matches={matches}
                players={players}
                mode="admin"
                scheduleTz={roomTz}
                onSetMatchTime={
                  scheduleMode === "auto"
                    ? undefined
                    : (matchId, time) =>
                        setMatchTime(matchId, time)
                          .then(() => reload())
                          .catch((e) => toast.error(extractErrorMessage(e, "Gagal set jam match.")))
                }
                onEditMatch={(matchId) => {
                  setBracketView("list");
                  requestAnimationFrame(() => {
                    requestAnimationFrame(() => {
                      const el = document.getElementById("editor-match-" + matchId);
                      if (el) {
                        el.scrollIntoView({ behavior: "smooth", block: "center" });
                      }
                    });
                  });
                }}
                onTeamClick={setLineupTeam}
              />
            )
          ) : bracketView === "list" ? (
            [...grouped.keys()]
              .sort((a, b) => a - b)
              .map((round) => (
                <div key={round} className="soft-card p-4">
                  <h3 className="mb-3 text-base font-semibold">{roundLabel(round, totalRounds)}</h3>
                  <div className="grid gap-3 md:grid-cols-2">
                    {(grouped.get(round) ?? []).map((m) => (
                      <BracketMatchCard
                        key={m._id}
                        match={m}
                        players={players}
                        onChanged={reload}
                        onResultChanged={autoRescheduleIfNeeded}
                        roomId={roomId}
                        actorLabel={actorLabel}
                      />
                    ))}
                  </div>
                </div>
              ))
          ) : (
            <BracketBoardView
              matches={matches}
              players={players}
              mode="admin"
              scheduleTz={roomTz}
              onSetMatchTime={
                scheduleMode === "auto"
                  ? undefined
                  : (matchId, time) =>
                      setMatchTime(matchId, time)
                        .then(() => reload())
                        .catch((e) => toast.error(extractErrorMessage(e, "Gagal set jam match.")))
              }
              onEditMatch={(matchId) => {
                setBracketView("list");
                // Two rAF: first for the view-flip render, second so
                // BracketMatchCard exists in the DOM before we scroll.
                requestAnimationFrame(() => {
                  requestAnimationFrame(() => {
                    const el = document.getElementById("editor-match-" + matchId);
                    if (el) {
                      el.scrollIntoView({
                        behavior: "smooth",
                        block: "center",
                      });
                    }
                  });
                });
              }}
              onTeamClick={setLineupTeam}
            />
          )}
        </div>
      )}
      <TeamLineupSheet
        teamName={lineupTeam}
        players={players}
        onClose={() => setLineupTeam(null)}
      />
    </section>
  );
}
