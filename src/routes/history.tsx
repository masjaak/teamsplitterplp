import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useConvex, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useUser } from "@clerk/tanstack-react-start";
import { History as HistoryIcon, Trophy, Award, User } from "lucide-react";
import { RouteErrorBoundary } from "../components/RouteErrorBoundary";
import { formatHistoryDateWib } from "../lib/history-date";
import {
  classifyHistoryPageResponse,
  mergeHistoryItems,
  type HistoryPage,
  type HistoryPaginationLifecycle,
} from "../lib/history-response";

export const Route = createFileRoute("/history")({
  head: () => ({ meta: [{ title: "History — Pak Login Pak" }] }),
  component: HistoryPage,
});

const lifecycleLabels: Record<string, string> = {
  registered: "Terdaftar",
  upcoming: "Upcoming",
  ready: "Ready",
  ongoing: "Ongoing",
  completed: "Completed",
  cancelled: "Dibatalkan",
  archived: "Archived",
};

function historyLifecycleLabel(item: HistoryPage["items"][number]["data"]) {
  return "lifecycle" in item && item.lifecycle
    ? (lifecycleLabels[item.lifecycle] ?? item.lifecycle)
    : "resultLabel" in item
      ? item.resultLabel
      : undefined;
}

function HistoryPage() {
  const [activeTab, setActiveTab] = useState<"tournaments" | "matches">("tournaments");

  return (
    <main className="page-shell calm history-v2-archive">
      <div className="page-frame history-v2-shell mx-auto max-w-4xl py-8">
        <header className="history-v2-intro mb-8">
          <p className="eyebrow">Riwayat</p>
          <h1 className="hero-display-md mt-1">History Match</h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Tournament yang lu ikut, hasil match, roster team, dan achievement yang pernah lu raih.
          </p>
        </header>
        <RouteErrorBoundary
          fallback={(retry) => (
            <HistoryMessage
              title="Riwayat belum berhasil dimuat."
              description="Periksa koneksi lalu coba lagi."
              onRetry={retry}
            />
          )}
        >
          <div className="history-v2-content">
            <HistoryQuery activeTab={activeTab} setActiveTab={setActiveTab} />
          </div>
        </RouteErrorBoundary>
      </div>
    </main>
  );
}

function HistoryQuery({
  activeTab,
  setActiveTab,
}: {
  activeTab: "tournaments" | "matches";
  setActiveTab: (tab: "tournaments" | "matches") => void;
}) {
  const [attempt, setAttempt] = useState(0);

  return (
    <HistoryQueryAttempt
      key={attempt}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      retryMalformed={() => setAttempt((current) => current + 1)}
    />
  );
}

function HistoryQueryAttempt({
  activeTab,
  setActiveTab,
  retryMalformed,
}: {
  activeTab: "tournaments" | "matches";
  setActiveTab: (tab: "tournaments" | "matches") => void;
  retryMalformed: () => void;
}) {
  const { user, isLoaded } = useUser();
  const convex = useConvex();
  const queryResult = useQuery(
    anyApi.playerHistory.getPlayerHistoryPage,
    isLoaded && user ? {} : "skip",
  );
  const retryStarted = useRef(false);
  const loadMoreStarted = useRef(false);
  const [loadedPage, setLoadedPage] = useState<HistoryPage | null>(null);
  const [loadMoreState, setLoadMoreState] = useState<HistoryPaginationLifecycle>("ready");
  useEffect(() => setLoadedPage(null), [queryResult]);
  const classification = classifyHistoryPageResponse(isLoaded ? queryResult : undefined);

  if (classification.state === "initial_loading") {
    return (
      <div className="space-y-4" aria-label="Memuat riwayat">
        <div className="h-24 w-full rounded-2xl bg-[var(--surface-frame)] animate-pulse" />
        <div className="h-48 w-full rounded-2xl bg-[var(--surface-frame)] animate-pulse" />
      </div>
    );
  }

  if (classification.state === "malformed") {
    return (
      <HistoryMessage
        title="Riwayat belum dapat dibaca."
        description="Data tersedia, tetapi formatnya belum sesuai. Coba lagi atau laporkan ke admin."
        onRetry={() => {
          if (retryStarted.current) return;
          retryStarted.current = true;
          retryMalformed();
        }}
      />
    );
  }

  if (classification.state === "genuine_empty") {
    return (
      <div className="soft-card flex flex-col items-center gap-4 p-10 text-center">
        <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--surface-frame)] text-[var(--ink-muted)]">
          <HistoryIcon className="h-7 w-7" aria-hidden />
        </div>
        <div>
          <p className="text-base font-semibold text-[var(--ink)]">
            Belum ada aktivitas atau event yang tercatat.
          </p>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Setelah lu ikut mabar/turney resmi, hasilnya bakal nempel di sini secara permanen —
            record win/loss, MVP, dan achievement.
          </p>
        </div>
      </div>
    );
  }

  const currentPage = loadedPage ?? classification.data;

  const loadMore = async () => {
    if (!currentPage.hasMore || !currentPage.nextCursor) return;
    if (loadMoreStarted.current) return;
    loadMoreStarted.current = true;
    setLoadMoreState("loading_more");
    try {
      const next = classifyHistoryPageResponse(
        await convex.query(anyApi.playerHistory.getPlayerHistoryPage, {
          cursor: currentPage.nextCursor,
        }),
      );
      if (!("data" in next)) throw new Error("Malformed History page");
      setLoadedPage({
        items: mergeHistoryItems(currentPage.items, next.data.items),
        nextCursor: next.data.nextCursor,
        hasMore: next.data.hasMore,
      });
      setLoadMoreState(next.data.hasMore ? "ready" : "complete");
    } catch {
      setLoadMoreState("load_more_error");
    } finally {
      loadMoreStarted.current = false;
    }
  };

  return (
    <HistoryReady
      page={currentPage}
      lifecycle={currentPage.hasMore ? loadMoreState : "complete"}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      onLoadMore={loadMore}
    />
  );
}

function HistoryMessage({
  title,
  description,
  onRetry,
}: {
  title: string;
  description: string;
  onRetry: () => void;
}) {
  return (
    <div className="soft-card flex flex-col items-center gap-3 p-10 text-center">
      <HistoryIcon className="h-7 w-7 text-[var(--ink-muted)]" aria-hidden />
      <div>
        <p className="text-base font-semibold text-[var(--ink)]">{title}</p>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">{description}</p>
      </div>
      <button type="button" onClick={onRetry} className="soft-button-secondary mt-1 text-xs">
        Coba Lagi
      </button>
    </div>
  );
}

function HistoryReady({
  page,
  lifecycle,
  activeTab,
  setActiveTab,
  onLoadMore,
}: {
  page: HistoryPage;
  lifecycle: HistoryPaginationLifecycle;
  activeTab: "tournaments" | "matches";
  setActiveTab: (tab: "tournaments" | "matches") => void;
  onLoadMore: () => void;
}) {
  const tournamentHistory = page.items.flatMap((item) =>
    item.type === "tournament" ? [item.data] : [],
  );
  const matchHistory = page.items.flatMap((item) => (item.type === "match" ? [item.data] : []));

  return (
    <div className="history-v2-list space-y-6">
      {/* Tabs */}
      <div
        className="history-v2-tabs flex border-b border-[var(--line)]"
        role="tablist"
        aria-label="Filter history"
      >
        <button
          role="tab"
          aria-selected={activeTab === "tournaments"}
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
          role="tab"
          aria-selected={activeTab === "matches"}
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
            const lifecycleLabel = historyLifecycleLabel(item);

            return (
              <div
                key={item._id}
                className={`history-v2-entry soft-card p-6 border transition-all ${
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
                        {formatHistoryDateWib(item.createdAt)}
                      </span>
                    </div>
                    <h3 className="mt-1 text-lg font-bold text-[var(--ink)]">
                      {item.tournamentName}
                    </h3>
                  </div>

                  {/* Placement Tag */}
                  {lifecycleLabel && (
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
                      {lifecycleLabel}
                    </span>
                  )}
                </div>

                <div className="mt-4 grid gap-4 border-t border-[var(--line)] pt-4 sm:grid-cols-2">
                  <div>
                    <p className="text-xs text-[var(--ink-secondary)]">
                      {item.participantMode === "individual"
                        ? "Participant"
                        : item.participantMode === "room"
                          ? "Pendaftaran"
                          : "Team"}
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-[var(--ink)]">{item.teamName}</p>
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
            const isScheduled = match.result === "scheduled";
            const resultLabel = isScheduled
              ? "Terjadwal"
              : match.result === "bye"
                ? "BYE"
                : isWin
                  ? match.advanced
                    ? "Menang · Lolos"
                    : "Menang"
                  : isLoss
                    ? match.advanced
                      ? "Kalah · Lanjut"
                      : "Kalah"
                    : "Selesai";

            return (
              <div
                key={match._id}
                className="history-v2-match soft-card p-4 flex items-center justify-between gap-4 border"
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
                    className={`inline-block text-sm font-extrabold px-2 py-0.5 rounded ${
                      isWin
                        ? "text-green-700 bg-green-50"
                        : isLoss
                          ? "text-red-700 bg-red-50"
                          : "text-slate-700 bg-slate-50"
                    }`}
                  >
                    {match.scoreFor !== undefined && match.scoreAgainst !== undefined
                      ? `${match.scoreFor} - ${match.scoreAgainst}`
                      : resultLabel}
                  </span>
                  <p className="mt-0.5 text-[10px] text-[var(--ink-muted)]">
                    {formatHistoryDateWib(match.matchDate ?? match.createdAt)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {page.hasMore && (
        <div className="flex flex-col items-center gap-2 pt-2">
          {lifecycle === "load_more_error" && (
            <p className="text-sm text-red-700">Riwayat berikutnya belum berhasil dimuat.</p>
          )}
          <button
            type="button"
            className="soft-button-secondary text-sm"
            disabled={lifecycle === "loading_more"}
            onClick={onLoadMore}
          >
            {lifecycle === "loading_more"
              ? "Memuat riwayat..."
              : lifecycle === "load_more_error"
                ? "Coba Lagi"
                : "Muat Riwayat Lainnya"}
          </button>
        </div>
      )}
    </div>
  );
}
