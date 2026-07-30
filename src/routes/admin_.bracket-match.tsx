import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Trophy, Swords } from "lucide-react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BracketBoardView } from "@/components/bracket/BracketBoardView";
import { getAdminToken } from "@/lib/admin-auth";
import {
  tournamentMatchesToBracketRows,
  tournamentParticipantsToPlayers,
} from "@/lib/tournament-bridge";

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
  const rows = useQuery(anyApi.tournaments.list, { adminToken }) as any[] | undefined;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedStageId, setSelectedStageId] = useState<string | null>(null);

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

  if (rows === undefined) {
    return (
      <AdminShell currentPath="/admin/bracket-match">
        <div className="soft-card mx-auto mt-6 max-w-2xl p-6 text-center text-sm text-[var(--ink-muted)]">
          Memuat tournament…
        </div>
      </AdminShell>
    );
  }

  if (rows.length === 0) {
    return (
      <AdminShell currentPath="/admin/bracket-match">
        <div className="mx-auto mt-6 max-w-2xl space-y-5">
          <section className="soft-card border-dashed p-6 text-center">
            <Trophy className="mx-auto h-10 w-10 text-[var(--ink-muted)]" />
            <h2 className="mt-4 font-semibold">Belum ada tournament yang dapat dikelola.</h2>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              Buat tournament melalui Tournament Management.
            </p>
            <Button asChild className="mt-4">
              <Link to="/admin/tournaments">Kelola Tournament</Link>
            </Button>
          </section>
        </div>
      </AdminShell>
    );
  }

  const stages = selectedTournament?.stages ?? [];
  const stageOptions = stages.filter((s: any) =>
    ["published", "active", "completed"].includes(s.status),
  );
  const activeStageId = selectedStageId ?? stageOptions[0]?._id ?? null;
  const participantMap = new Map<string, string>(
    selectedTournament?.participants?.map((p: any) => [p._id, p.displayName]) ?? [],
  );
  const bracketMatches = bracket?.matches ?? [];
  const participants = bracket?.participants ?? [];

  return (
    <AdminShell currentPath="/admin/bracket-match">
      <div className="mx-auto max-w-6xl space-y-5">
        {published.length === 0 ? (
          <section className="soft-card border-dashed p-6 text-center">
            <h2 className="font-semibold">Tournament belum memiliki published bracket.</h2>
                <p className="mt-1 text-sm text-[var(--ink-muted)]">
                  Publikasikan bracket di Format & Bracket, lalu pilih tournament di sini.
                </p>
            <Button asChild className="mt-4">
              <Link to="/admin/tournaments">Buka Tournament Management</Link>
            </Button>
          </section>
        ) : (
          <>
            <section className="soft-card p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="font-semibold">Pilih tournament untuk melihat bracket.</h2>
                  <p className="mt-1 text-sm text-[var(--ink-muted)]">
                    {rows.length} tournament · {published.length} published
                  </p>
                </div>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {published.map((row: any) => {
                  const stage = row.currentStage;
                  const isSelected = row._id === selectedId;
                  return (
                    <button
                      key={row._id}
                      type="button"
                      onClick={() => {
                        setSelectedId(row._id);
                        setSelectedStageId(stage?._id ?? null);
                      }}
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
                    {stageOptions.length > 1 && (
                      <div className="flex gap-1">
                        {stageOptions.map((s: any) => (
                          <button
                            key={s._id}
                            type="button"
                            onClick={() => setSelectedStageId(s._id)}
                            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                              s._id === activeStageId
                                ? "bg-[var(--ink)] text-[var(--surface)]"
                                : "bg-[var(--surface-frame)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                            }`}
                          >
                            {s.name}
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
                    <Button asChild variant="outline" size="sm">
                      <Link
                        to="/admin/bracket/$roomCode"
                        params={{ roomCode: selectedTournament.room?.roomCode ?? "" }}
                      >
                        <Trophy /> Legacy Bracket
                      </Link>
                    </Button>
                  </div>
                </div>

                {stageOptions.length === 0 ? (
                  <p className="mt-4 text-sm text-[var(--ink-muted)]">
                    Tournament belum memiliki stage yang dipublish. Buka Format & Bracket untuk
                    generate dan publish.
                  </p>
                ) : bracket === undefined ? (
                  <p className="mt-4 text-sm text-[var(--ink-muted)]">
                    Memuat bracket…
                  </p>
                ) : bracket === null ? (
                  <p className="mt-4 text-sm text-[var(--ink-muted)]">
                    Bracket tidak tersedia untuk stage ini.
                  </p>
                ) : (
                  <div className="mt-4">
                    <BracketBoardView
                      matches={tournamentMatchesToBracketRows(
                        bracketMatches,
                        new Map(
                          participants.map((p: any) => [p.participantId, p.displayName]),
                        ),
                      )}
                      players={tournamentParticipantsToPlayers(participants)}
                      mode="public"
                    />
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </AdminShell>
  );
}
