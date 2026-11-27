import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useConvex, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useUser } from "@clerk/tanstack-react-start";
import { ClockCounterClockwise } from "@phosphor-icons/react/ssr";
import { RouteErrorBoundary } from "../components/RouteErrorBoundary";
import { formatHistoryDateWib, HISTORY_TIME_ZONE } from "../lib/history-date";
import {
  classifyHistoryPageResponse,
  mergeHistoryItems,
  type HistoryPage,
  type HistoryPaginationLifecycle,
  type MatchHistoryItem,
  type TournamentHistoryItem,
} from "../lib/history-response";
import {
  ACTIVE_LIFECYCLES,
  HistoryDetail,
  MatchRow,
  StatusTag,
  historyLifecycleLabel,
  participationLabel,
} from "@/features/history/HistoryRecords";

// History — Pen P19DqG (1440) … IQvmy (320): "Jejak mainmu." + Turnamen / Match
// Detail tabs, year-grouped records; detail R1iOYH/gfbJz; empty g83pzu/dm30S.
export const Route = createFileRoute("/history")({
  head: () => ({ meta: [{ title: "History — Pak Login Pak" }] }),
  component: HistoryPage,
});

const dayMonth = new Intl.DateTimeFormat("id-ID", {
  timeZone: HISTORY_TIME_ZONE,
  day: "numeric",
  month: "short",
});
const yearOf = (value: number) =>
  new Intl.DateTimeFormat("id-ID", { timeZone: HISTORY_TIME_ZONE, year: "numeric" }).format(
    new Date(value),
  );
function HistoryPage() {
  const [activeTab, setActiveTab] = useState<"tournaments" | "matches">("tournaments");

  return (
    <main className="plp-m-page plp-m-history">
      <section className="plp-m-intro">
        <h1 className="plp-m-page-title">Jejak mainmu.</h1>
        <p className="plp-m-body-secondary">Turnamen yang kamu ikuti, beserta hasil match-nya.</p>
      </section>
      <RouteErrorBoundary
        fallback={(retry) => (
          <HistoryMessage
            title="Riwayat belum berhasil dimuat."
            description="Periksa koneksi lalu coba lagi."
            onRetry={retry}
          />
        )}
      >
        <HistoryQuery activeTab={activeTab} setActiveTab={setActiveTab} />
      </RouteErrorBoundary>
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
      <div className="plp-m-history-loading" aria-busy="true" aria-label="Memuat riwayat">
        <div className="plp-m-skeleton" />
        <div className="plp-m-skeleton" />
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

  if (classification.state === "genuine_empty") return <HistoryEmpty />;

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

function HistoryEmpty() {
  return (
    <section className="plp-m-history-empty">
      <ClockCounterClockwise size={32} aria-hidden />
      <h2 className="plp-m-section-title">Belum ada partisipasi</h2>
      <p className="plp-m-body-secondary">
        Pilih room yang sesuai waktumu. Setelah ikut, catatannya akan muncul di History.
      </p>
      <Link to="/jadwal" className="plp-m-btn plp-m-btn--fixed">
        Lihat Room
      </Link>
    </section>
  );
}

// Pen feedback/error (a6cRM): message + secondary retry, no page reload.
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
    <section className="plp-m-feedback plp-m-feedback--error" role="alert">
      <p className="plp-m-feedback-title">{title}</p>
      <p className="plp-m-body-secondary">{description}</p>
      <button
        type="button"
        onClick={onRetry}
        className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
      >
        Coba Lagi
      </button>
    </section>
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
  const [detailId, setDetailId] = useState<string | null>(null);
  const tournamentHistory = page.items.flatMap((item) =>
    item.type === "tournament" ? [item.data] : [],
  );
  const matchHistory = page.items.flatMap((item) => (item.type === "match" ? [item.data] : []));
  const detail = tournamentHistory.find((item) => item._id === detailId);

  if (detail) {
    return (
      <HistoryDetail
        item={detail}
        matches={matchHistory.filter((m) => m.tournamentId === detail.tournamentId)}
        onBack={() => setDetailId(null)}
      />
    );
  }

  const years = [...new Set(tournamentHistory.map((item) => yearOf(item.createdAt)))];

  return (
    <>
      <div className="plp-m-tabs" role="tablist" aria-label="Filter history">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "tournaments"}
          onClick={() => setActiveTab("tournaments")}
        >
          Turnamen ({tournamentHistory.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "matches"}
          onClick={() => setActiveTab("matches")}
        >
          Match Detail ({matchHistory.length})
        </button>
      </div>

      {activeTab === "tournaments" ? (
        <>
          {tournamentHistory.length === 0 ? (
            <p className="plp-m-body-secondary">Belum ada turnamen di halaman ini.</p>
          ) : null}
          {years.map((year) => (
            <section key={year} className="plp-m-section" aria-label={`Riwayat ${year}`}>
              <h2 className="plp-m-section-title">{year}</h2>
              <ul className="plp-m-history-records">
                {tournamentHistory
                  .filter((item) => yearOf(item.createdAt) === year)
                  .map((item) => {
                    const lifecycleLabel = historyLifecycleLabel(item);
                    const active = !!item.lifecycle && ACTIVE_LIFECYCLES.has(item.lifecycle);
                    const isChampion = item.placement === 1 || item.resultLabel === "Champion";
                    return (
                      <li key={item._id} className="plp-m-history-record">
                        <p className="plp-m-history-date">
                          {dayMonth.format(new Date(item.createdAt))}
                        </p>
                        <div className="plp-m-history-identity">
                          <h3 className="plp-m-section-title">{item.tournamentName}</h3>
                          <p className="plp-m-body-secondary">
                            {participationLabel(item.participantMode)} · Role {item.role || "—"}
                          </p>
                          {lifecycleLabel ? (
                            <StatusTag
                              label={lifecycleLabel}
                              tone={active || isChampion ? "success" : "neutral"}
                            />
                          ) : null}
                        </div>
                        {active && item.roomCode ? (
                          <Link
                            to="/room/$roomCode"
                            params={{ roomCode: item.roomCode }}
                            className="plp-m-btn plp-m-btn--tertiary plp-m-btn--fixed"
                          >
                            Lihat room
                          </Link>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setDetailId(item._id)}
                            className="plp-m-btn plp-m-btn--tertiary plp-m-btn--fixed"
                          >
                            Lihat detail
                          </button>
                        )}
                      </li>
                    );
                  })}
              </ul>
            </section>
          ))}
          <aside className="plp-m-history-context">
            <p className="plp-m-subheading">Riwayat partisipasimu</p>
            <p className="plp-m-body-secondary">
              Buka Match Detail untuk melihat ronde dan hasil pertandingan yang sudah tercatat.
            </p>
          </aside>
        </>
      ) : matchHistory.length === 0 ? (
        <p className="plp-m-body-secondary">Belum ada match yang tercatat.</p>
      ) : (
        <ul className="plp-m-history-matches">
          {matchHistory.map((match) => (
            <MatchRow key={match._id} match={match} showTournament />
          ))}
        </ul>
      )}

      {page.hasMore && (
        <div className="plp-m-history-more">
          {lifecycle === "load_more_error" && (
            <p className="plp-m-field-error">Riwayat berikutnya belum berhasil dimuat.</p>
          )}
          <button
            type="button"
            className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
            disabled={lifecycle === "loading_more"}
            aria-busy={lifecycle === "loading_more" || undefined}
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
    </>
  );
}

// Detail — Pen R1iOYH (1440) / gfbJz (390). Matches are those already loaded for this tournament.
