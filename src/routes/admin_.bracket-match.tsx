import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Trophy, Swords, AlertCircle, RefreshCw } from "lucide-react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { BracketBoardView } from "@/components/bracket/BracketBoardView";
import { getAdminToken } from "@/lib/admin-auth";
import {
  tournamentMatchesToBracketRows,
  tournamentParticipantsToPlayers,
} from "@/lib/tournament-bridge";

type SourceMode = "tournament" | "legacy";

export const Route = createFileRoute("/admin_/bracket-match")({
  head: () => ({ meta: [{ title: "Bracket Match — Admin" }] }),
  component: AdminBracketMatchRoute,
});

function AdminBracketMatchRoute() {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return getAdminToken() !== null;
  });
  useEffect(() => {
    const recheck = () => setUnlocked(getAdminToken() !== null);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);
  if (!unlocked)
    return <AdminLoginGate pageTitle="Bracket Match" onUnlock={() => setUnlocked(true)} />;
  return <BracketMatchContent />;
}

function BracketMatchContent() {
  const adminToken = getAdminToken() ?? "";
  const [source, setSource] = useState<SourceMode>("tournament");
  const rows = useQuery(anyApi.tournaments.list, { adminToken }) as any[] | undefined;
  const rooms = useQuery(anyApi.rooms.listRooms) as any[] | undefined;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedStageId, setSelectedStageId] = useState<string | null>(null);
  const [legacyRoomCode, setLegacyRoomCode] = useState<string | null>(null);

  const published = useMemo(() => {
    if (!rows) return [];
    return rows.filter(
      (r: any) =>
        r.currentStage &&
        ["published", "active", "completed"].includes(r.currentStage.status),
    );
  }, [rows]);

  const selectedTournament = useMemo(
    () => rows?.find((r: any) => r._id === selectedId) ?? null,
    [rows, selectedId],
  );

  const bracket = useQuery(
    anyApi.tournaments.getPublishedBracket,
    selectedTournament && selectedStageId
      ? { tournamentId: selectedTournament._id, stageId: selectedStageId }
      : "skip",
  ) as any;

  const queryLoading = rows === undefined;
  const queryEmpty = rows !== undefined && rows.length === 0;

  function handleSourceChange(newSource: string) {
    if (newSource === "legacy") {
      setSource("legacy");
      setSelectedId(null);
      setSelectedStageId(null);
    } else {
      setSource("tournament");
      setLegacyRoomCode(null);
    }
  }

  function handleTournamentSelect(id: string, stageId: string | null) {
    setSelectedId(id);
    setSelectedStageId(stageId);
  }

  return (
    <AdminShell currentPath="/admin/bracket-match">
      <div className="mx-auto max-w-6xl space-y-5">
        <section className="soft-card p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-semibold">Sumber Bracket</h2>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">
                Pilih sumber bracket yang akan dikelola.
              </p>
            </div>
            <SoftSelect
              value={source}
              onValueChange={handleSourceChange}
              className="min-w-[200px]"
            >
              <SoftSelectItem value="tournament">Tournament Management</SoftSelectItem>
              <SoftSelectItem value="legacy">Legacy Bracket</SoftSelectItem>
            </SoftSelect>
          </div>
        </section>

        {source === "tournament" && (
          <TournamentPanel
            rows={rows}
            published={published}
            selectedId={selectedId}
            selectedStageId={selectedStageId}
            selectedTournament={selectedTournament}
            bracket={bracket}
            queryLoading={queryLoading}
            queryEmpty={queryEmpty}
            onSelectTournament={handleTournamentSelect}
            onSelectStage={setSelectedStageId}
          />
        )}

        {source === "legacy" && (
          <LegacyPanel
            rooms={rooms}
            legacyRoomCode={legacyRoomCode}
            onSelectRoom={setLegacyRoomCode}
          />
        )}
      </div>
    </AdminShell>
  );
}

function ErrorBlock({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <section className="soft-card border-dashed p-6 text-center">
      <AlertCircle className="mx-auto h-10 w-10 text-[var(--danger)]" />
      <h2 className="mt-4 font-semibold">Data bracket sementara tidak dapat dimuat.</h2>
      <p className="mt-1 text-sm text-[var(--ink-muted)]">{message}</p>
      {onRetry && (
        <Button variant="outline" className="mt-4" onClick={onRetry}>
          <RefreshCw /> Coba Lagi
        </Button>
      )}
    </section>
  );
}

function TournamentPanel({
  rows,
  published,
  selectedId,
  selectedStageId,
  selectedTournament,
  bracket,
  queryLoading,
  queryEmpty,
  onSelectTournament,
  onSelectStage,
}: {
  rows: any[] | undefined;
  published: any[];
  selectedId: string | null;
  selectedStageId: string | null;
  selectedTournament: any;
  bracket: any;
  queryLoading: boolean;
  queryEmpty: boolean;
  onSelectTournament: (id: string, stageId: string | null) => void;
  onSelectStage: (id: string | null) => void;
}) {
  if (rows === undefined) {
    return (
      <div className="soft-card mx-auto max-w-2xl p-6 text-center text-sm text-[var(--ink-muted)]">
        Memuat tournament…
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <section className="soft-card border-dashed p-6 text-center">
          <Trophy className="mx-auto h-10 w-10 text-[var(--ink-muted)]" />
          <h2 className="mt-4 font-semibold">Belum ada tournament.</h2>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Buat tournament melalui Tournament Management.
          </p>
          <Button asChild className="mt-4">
            <Link to="/admin/tournaments">Kelola Tournament</Link>
          </Button>
        </section>
      </div>
    );
  }

  const stages = selectedTournament?.stages ?? [];
  const stageOptions = stages.filter((s: any) =>
    ["ready", "published", "active", "completed"].includes(s.status),
  );
  const activeStageId = selectedStageId ?? stageOptions[0]?._id ?? null;
  const bracketMatches = bracket?.matches ?? [];
  const bracketParticipants = bracket?.participants ?? [];

  return (
    <div className="space-y-5">
      {published.length === 0 ? (
        <section className="soft-card border-dashed p-6 text-center">
          <h2 className="font-semibold">Tournament belum memiliki published bracket.</h2>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Buka Format & Bracket untuk generate dan publish.
          </p>
          <Button asChild className="mt-4">
            <Link to="/admin/tournaments">Buka Tournament Management</Link>
          </Button>
        </section>
      ) : (
        <>
          <section className="soft-card p-4 sm:p-5">
            <h2 className="mb-3 font-semibold">Pilih tournament untuk melihat bracket.</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {published.map((row: any) => {
                const stage = row.currentStage;
                const isSelected = row._id === selectedId;
                return (
                  <button
                    key={row._id}
                    type="button"
                    onClick={() => onSelectTournament(row._id, stage?._id ?? null)}
                    className={`rounded-xl border p-4 text-left text-sm transition-colors ${
                      isSelected
                        ? "border-[var(--ink)] bg-[var(--surface-frame)]"
                        : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--ink-muted)]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="truncate font-semibold">{row.name}</span>
                      <Badge variant="outline" className="shrink-0">
                        {row.status}
                      </Badge>
                    </div>
                    <p className="mt-2 text-xs text-[var(--ink-muted)]">
                      {row.room?.title ?? "—"} · {row.participantCount} participant ·{" "}
                      {row.participantMode}
                    </p>
                    {stage && (
                      <p className="mt-1 text-xs text-[var(--ink-muted)]">
                        Stage {stage.order}: {stage.name} ({stage.status})
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {selectedTournament && (
            <section className="soft-card p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="text-sm font-semibold">{selectedTournament.name}</span>
                  <Badge variant="outline" className="shrink-0">
                    {selectedTournament.participantMode}
                  </Badge>
                  {stageOptions.length > 1 && (
                    <div className="flex gap-1">
                      {stageOptions.map((s: any) => (
                        <button
                          key={s._id}
                          type="button"
                          onClick={() => onSelectStage(s._id)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                            s._id === activeStageId
                              ? "bg-[var(--ink)] text-[var(--surface)]"
                              : "bg-[var(--surface-frame)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                          }`}
                        >
                          Stage {s.order}: {s.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button asChild variant="outline" size="sm">
                    <Link
                      to="/admin/tournaments/$tournamentId"
                      params={{ tournamentId: selectedTournament._id }}
                      search={{ tab: "format" }}
                    >
                      <Swords /> Format & Bracket
                    </Link>
                  </Button>
                </div>
              </div>

              {stageOptions.length === 0 ? (
                <div className="mt-4 space-y-3">
                  <p className="text-sm text-[var(--ink-muted)]">
                    Bracket tournament ini belum dibuat. Buka Format & Bracket untuk generate.
                  </p>
                  <Button asChild size="sm">
                    <Link
                      to="/admin/tournaments/$tournamentId"
                      params={{ tournamentId: selectedTournament._id }}
                      search={{ tab: "format" }}
                    >
                      Buka Format & Bracket
                    </Link>
                  </Button>
                </div>
              ) : bracket === undefined ? (
                <p className="mt-4 text-sm text-[var(--ink-muted)]">Memuat bracket…</p>
              ) : bracket === null ? (
                <div className="mt-4 space-y-3">
                  <p className="text-sm text-[var(--ink-muted)]">
                    Bracket sudah dibuat dan menunggu dipublish.
                  </p>
                  <Button asChild size="sm">
                    <Link
                      to="/admin/tournaments/$tournamentId"
                      params={{ tournamentId: selectedTournament._id }}
                      search={{ tab: "format" }}
                    >
                      Review & Publish
                    </Link>
                  </Button>
                </div>
              ) : (
                <div className="mt-4">
                  <div className="mb-3 flex items-center gap-3 text-xs text-[var(--ink-muted)]">
                    <span>{bracketParticipants.length} participant</span>
                    <span>·</span>
                    <span>{bracketMatches.length} match</span>
                    <span>·</span>
                    <span>{selectedTournament.participantMode}</span>
                  </div>
                  <BracketBoardView
                    matches={tournamentMatchesToBracketRows(
                      bracketMatches,
                      new Map(
                        bracketParticipants.map((p: any) => [p.participantId, p.displayName]),
                      ),
                    )}
                    players={tournamentParticipantsToPlayers(bracketParticipants)}
                    mode="public"
                  />
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}

function LegacyPanel({
  rooms,
  legacyRoomCode,
  onSelectRoom,
}: {
  rooms: any[] | undefined;
  legacyRoomCode: string | null;
  onSelectRoom: (code: string | null) => void;
}) {
  const availableRooms = useMemo(() => {
    if (!rooms) return [];
    return rooms
      .filter((r: any) => r.status !== "archived")
      .sort((a: any, b: any) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  }, [rooms]);

  if (rooms === undefined) {
    return (
      <div className="soft-card mx-auto max-w-2xl p-6 text-center text-sm text-[var(--ink-muted)]">
        Memuat room…
      </div>
    );
  }

  if (availableRooms.length === 0) {
    return (
      <section className="soft-card border-dashed p-6 text-center">
        <Trophy className="mx-auto h-10 w-10 text-[var(--ink-muted)]" />
        <h2 className="mt-4 font-semibold">Belum ada room yang tersedia.</h2>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          Legacy bracket membutuhkan room dengan pemain terdaftar.
        </p>
        <Button asChild className="mt-4">
          <Link to="/admin">Ke Admin Dashboard</Link>
        </Button>
      </section>
    );
  }

  return (
    <section className="soft-card p-4 sm:p-5">
      <h2 className="mb-3 font-semibold">Pilih room untuk membuka Legacy Bracket.</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {availableRooms.map((room: any) => {
          const isSelected = room.roomCode === legacyRoomCode;
          return (
            <button
              key={room._id}
              type="button"
              onClick={() => onSelectRoom(room.roomCode)}
              className={`rounded-xl border p-4 text-left text-sm transition-colors ${
                isSelected
                  ? "border-[var(--ink)] bg-[var(--surface-frame)]"
                  : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--ink-muted)]"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="truncate font-semibold">{room.title}</span>
                <Badge variant="outline" className="shrink-0">
                  {room.status}
                </Badge>
              </div>
              <p className="mt-2 text-xs text-[var(--ink-muted)]">
                {room.maxPlayers} player max · {room.roomCode}
              </p>
            </button>
          );
        })}
      </div>
      {legacyRoomCode && (
        <div className="mt-5 border-t border-[var(--line)] pt-5 text-center">
          <p className="mb-3 text-sm text-[var(--ink-muted)]">
            Buka halaman Legacy Bracket untuk mengelola bracket room <strong>{legacyRoomCode}</strong>.
          </p>
          <Button asChild>
            <Link to="/admin/bracket/$roomCode" params={{ roomCode: legacyRoomCode }}>
              <Trophy /> Buka Legacy Bracket
            </Link>
          </Button>
        </div>
      )}
    </section>
  );
}
