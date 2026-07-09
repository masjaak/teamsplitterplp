import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useUser } from "@clerk/tanstack-react-start";
import { History as HistoryIcon, Trophy, Award, Users, Swords, User } from "lucide-react";

export const Route = createFileRoute("/history")({
  head: () => ({ meta: [{ title: "History — Pak Login Pak" }] }),
  component: HistoryPage,
});

type TournamentHistoryItem = {
  _id: string;
  tournamentId: string;
  roomCode: string;
  tournamentName: string;
  seasonLabel: string;
  teamName: string;
  rosterSnapshot: string[];
  playerNameSnapshot: string;
  mlbbNicknameSnapshot: string;
  mlbbIdSnapshot?: string;
  role?: string;
  placement?: string | number;
  resultLabel?: string;
  achievementLabels: string[];
  createdAt: number;
};

type MatchHistoryItem = {
  _id: string;
  tournamentId: string;
  roomCode: string;
  matchId: string;
  teamName: string;
  opponentTeamName: string;
  roundLabel: string;
  bracketStage?: string;
  matchDate?: number;
  scoreFor: number;
  scoreAgainst: number;
  result: "win" | "loss" | "draw";
};

function HistoryPage() {
  const { user, isLoaded } = useUser();
  const queryResult = useQuery(
    anyApi.playerHistory.getPlayerHistory,
    isLoaded && user ? { clerkUserId: user.id } : "skip"
  );

  const [activeTab, setActiveTab] = useState<"tournaments" | "matches">("tournaments");

  if (!isLoaded || queryResult === undefined) {
    return (
      <main className="page-shell calm">
        <div className="page-frame mx-auto max-w-2xl py-8">
          <header className="mb-6 animate-pulse">
            <div className="h-4 w-12 rounded bg-[var(--surface-frame)]"></div>
            <div className="mt-2 h-8 w-48 rounded bg-[var(--surface-frame)]"></div>
            <div className="mt-2 h-4 w-64 rounded bg-[var(--surface-frame)]"></div>
          </header>
          <div className="space-y-4">
            <div className="h-24 w-full rounded-2xl bg-[var(--surface-frame)] animate-pulse"></div>
            <div className="h-48 w-full rounded-2xl bg-[var(--surface-frame)] animate-pulse"></div>
          </div>
        </div>
      </main>
    );
  }

  // Normalize data — deployed Convex may still return the old shape
  // without tournamentHistory/matchHistory arrays. Default to empty
  // so the UI never crashes on undefined.length.
  const raw = queryResult as Record<string, unknown> | null | undefined;
  const tournamentHistory: TournamentHistoryItem[] = Array.isArray(raw?.tournamentHistory) ? raw.tournamentHistory as TournamentHistoryItem[] : [];
  const matchHistory: MatchHistoryItem[] = Array.isArray(raw?.matchHistory) ? raw.matchHistory as MatchHistoryItem[] : [];
  const tournamentsParticipated = typeof raw?.tournamentsParticipated === "number" ? raw.tournamentsParticipated : 0;
  const tournamentsWon = typeof raw?.tournamentsWon === "number" ? raw.tournamentsWon : 0;
  const rsvpYesCount = typeof raw?.rsvpYesCount === "number" ? raw.rsvpYesCount : 0;
  const attendancePresentCount = typeof raw?.attendancePresentCount === "number" ? raw.attendancePresentCount : 0;
  const mostPlayedRole = typeof raw?.mostPlayedRole === "string" ? raw.mostPlayedRole : null;

  const hasHistory = tournamentHistory.length > 0 || matchHistory.length > 0;

  const formatDate = (dateMs?: number) => {
    if (!dateMs) return "";
    return new Date(dateMs).toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };

  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-2xl py-8">
        <header className="mb-6">
          <p className="eyebrow">Riwayat</p>
          <h1 className="hero-display-md mt-1">History Match</h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Tournament yang lu ikut, hasil match, roster team, dan achievement yang pernah lu raih.
          </p>
        </header>

        {!hasHistory ? (
          <div className="soft-card flex flex-col items-center gap-4 p-10 text-center">
            <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--surface-frame)] text-[var(--ink-muted)]">
              <HistoryIcon className="h-7 w-7" aria-hidden />
            </div>
            <div>
              <p className="text-base font-semibold text-[var(--ink)]">
                Belum ada riwayat
              </p>
              <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                Setelah lu ikut mabar/turney resmi, hasilnya bakal nempel di
                sini secara permanen — record win/loss, MVP, dan achievement.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Summary Cards */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="soft-card p-4 text-center">
                <p className="text-xs font-semibold text-[var(--ink-secondary)]">Ikut Turnamen</p>
                <p className="mt-2 text-2xl font-bold text-[var(--ink)]">
                  {tournamentsParticipated}
                </p>
              </div>
              <div className="soft-card p-4 text-center border-amber-500/20 bg-amber-50/10">
                <p className="text-xs font-semibold text-amber-700/80">Total Juara 1</p>
                <p className="mt-2 text-2xl font-bold text-amber-600">
                  {tournamentsWon}
                </p>
              </div>
              <div className="soft-card p-4 text-center">
                <p className="text-xs font-semibold text-[var(--ink-secondary)]">Role Terbanyak</p>
                <p className="mt-2 text-lg font-bold text-[var(--ink)] truncate">
                  {mostPlayedRole || "—"}
                </p>
              </div>
              <div className="soft-card p-4 text-center">
                <p className="text-xs font-semibold text-[var(--ink-secondary)]">Kehadiran Mabar</p>
                <p className="mt-2 text-2xl font-bold text-[var(--ink)]">
                  {rsvpYesCount > 0
                    ? `${Math.round(
                        (attendancePresentCount / rsvpYesCount) * 100
                      )}%`
                    : "—"}
                </p>
              </div>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-[var(--line)]">
              <button
                onClick={() => setActiveTab("tournaments")}
                className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors ${
                  activeTab === "tournaments"
                    ? "border-[var(--ink)] text-[var(--ink)]"
                    : "border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                }`}
              >
                Turnamen ({tournamentHistory.length})
              </button>
              <button
                onClick={() => setActiveTab("matches")}
                className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors ${
                  activeTab === "matches"
                    ? "border-[var(--ink)] text-[var(--ink)]"
                    : "border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                }`}
              >
                Match Detail ({matchHistory.length})
              </button>
            </div>

            {/* Tab Content */}
            {activeTab === "tournaments" ? (
              <div className="space-y-4">
                {tournamentHistory.map((item) => {
                  const isChampion = item.placement === 1 || item.resultLabel === "Champion";
                  const isRunnerUp = item.placement === 2 || item.resultLabel === "Runner-up";

                  return (
                    <div
                      key={item._id}
                      className={`soft-card p-6 border transition-all ${
                        isChampion
                          ? "border-amber-500/30 bg-amber-500/[0.02]"
                          : isRunnerUp
                          ? "border-slate-400/30 bg-slate-400/[0.02]"
                          : ""
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                              {item.seasonLabel}
                            </span>
                            <span className="h-1 w-1 rounded-full bg-[var(--ink-muted)]"></span>
                            <span className="text-xs text-[var(--ink-secondary)]">
                              {formatDate(item.createdAt)}
                            </span>
                          </div>
                          <h3 className="mt-1 text-lg font-bold text-[var(--ink)]">
                            {item.tournamentName}
                          </h3>
                        </div>

                        {/* Placement Tag */}
                        {item.resultLabel && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                              isChampion
                                ? "bg-amber-100 text-amber-800"
                                : isRunnerUp
                                ? "bg-slate-100 text-slate-800"
                                : "bg-[var(--surface-frame)] text-[var(--ink-secondary)]"
                            }`}
                          >
                            {isChampion && <Trophy className="h-3.5 w-3.5" />}
                            {item.resultLabel}
                          </span>
                        )}
                      </div>

                      <div className="mt-4 grid gap-4 border-t border-[var(--line)] pt-4 sm:grid-cols-2">
                        <div>
                          <p className="text-xs text-[var(--ink-secondary)]">Team</p>
                          <p className="mt-0.5 text-sm font-bold text-[var(--ink)]">
                            {item.teamName}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-[var(--ink-secondary)]">Role di Team</p>
                          <p className="mt-0.5 text-sm font-semibold text-[var(--ink)]">
                            {item.role || "—"}
                          </p>
                        </div>
                      </div>

                      {/* Achievements */}
                      {item.achievementLabels.length > 0 && (
                        <div className="mt-4">
                          <p className="text-xs text-[var(--ink-secondary)] mb-1.5">Pencapaian</p>
                          <div className="flex flex-wrap gap-1.5">
                            {item.achievementLabels.map((badge, idx) => (
                              <span
                                key={idx}
                                className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface-frame)] px-2 py-0.5 text-xs font-semibold text-[var(--ink)] border border-[var(--line)]"
                              >
                                <Award className="h-3 w-3 text-amber-500" />
                                {badge}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Roster Snapshot */}
                      {item.rosterSnapshot && item.rosterSnapshot.length > 0 && (
                        <div className="mt-4">
                          <p className="text-xs text-[var(--ink-secondary)] mb-1.5">Teammates</p>
                          <div className="flex flex-wrap gap-1">
                            {item.rosterSnapshot.map((name, idx) => (
                              <span
                                key={idx}
                                className="inline-flex items-center gap-1 rounded-md bg-[var(--surface-frame)] px-2 py-0.5 text-xs text-[var(--ink-secondary)]"
                              >
                                <User className="h-3 w-3 text-[var(--ink-muted)]" />
                                {name}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-3">
                {matchHistory.map((match) => {
                  const isWin = match.result === "win";
                  const isLoss = match.result === "loss";

                  return (
                    <div
                      key={match._id}
                      className="soft-card p-4 flex items-center justify-between gap-4 border"
                    >
                      <div className="flex items-center gap-3">
                        {/* Win/Loss Indicator dot */}
                        <span
                          className={`h-2.5 w-2.5 rounded-full flex-shrink-0 ${
                            isWin ? "bg-green-500" : isLoss ? "bg-red-500" : "bg-slate-400"
                          }`}
                        ></span>

                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-[var(--ink-secondary)]">
                              {match.roundLabel}
                            </span>
                            <span className="h-1 w-1 rounded-full bg-[var(--ink-muted)]"></span>
                            <span className="text-[10px] uppercase font-bold tracking-wider text-[var(--ink-muted)]">
                              {match.bracketStage || "—"} bracket
                            </span>
                          </div>
                          <div className="mt-0.5 text-sm">
                            <span className="font-bold text-[var(--ink)]">{match.teamName}</span>{" "}
                            <span className="text-[var(--ink-secondary)]">vs</span>{" "}
                            <span className="font-semibold text-[var(--ink-secondary)]">
                              {match.opponentTeamName}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right">
                        <span
                          className={`inline-block font-mono text-sm font-extrabold px-2 py-0.5 rounded ${
                            isWin
                              ? "text-green-700 bg-green-50"
                              : isLoss
                              ? "text-red-700 bg-red-50"
                              : "text-slate-700 bg-slate-50"
                          }`}
                        >
                          {match.scoreFor} - {match.scoreAgainst}
                        </span>
                        <p className="mt-0.5 text-[10px] text-[var(--ink-muted)]">
                          {formatDate(match.matchDate)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
