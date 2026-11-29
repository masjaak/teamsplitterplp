import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TeamLogo } from "@/components/ui/team-badge";
import type { TeamGenerationPreview } from "./team-generation-types";

/**
 * Team board for the unsaved team draft. Every roster is visible at once; the admin taps
 * one player, then a player on another team, and the server re-balances the swap.
 * Tapping a teammate moves the selection; tapping the selected player clears it.
 */
export function TournamentGenerationPreview({
  preview,
  loading,
  saving,
  onSwapPlayers,
  onRandomize,
  onApprove,
  onCancel,
}: {
  preview: TeamGenerationPreview;
  loading: boolean;
  saving: boolean;
  onSwapPlayers: (firstPlayerId: string, secondPlayerId: string) => Promise<void>;
  /** Random mode: shuffle players within their role across teams. */
  onRandomize?: () => void;
  onApprove: () => void;
  onCancel: () => void;
}) {
  const [selectedId, setSelectedId] = useState("");
  useEffect(() => setSelectedId(""), [preview?.fingerprint]);

  const teamOf = new Map(
    preview.teams.flatMap((team) =>
      team.players.map((player) => [player.playerId, team.teamIndex]),
    ),
  );
  const selectedName = preview.teams
    .flatMap((team) => team.players)
    .find((player) => player.playerId === selectedId);

  function tap(playerId: string) {
    if (loading || saving) return;
    if (!selectedId || playerId === selectedId) {
      setSelectedId(playerId === selectedId ? "" : playerId);
      return;
    }
    if (teamOf.get(playerId) === teamOf.get(selectedId)) {
      setSelectedId(playerId);
      return;
    }
    const first = selectedId;
    setSelectedId("");
    void onSwapPlayers(first, playerId);
  }

  return (
    <section
      aria-label="Preview pembagian team"
      className="mt-5 rounded-2xl border border-[var(--action)]/30 bg-[var(--surface-frame)] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">Draft pembagian team</h3>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            {preview.teamCount} team · {preview.assignedPlayerCount} pemain · selisih kekuatan
            terbesar {preview.scoreGap.toLocaleString("id-ID")} poin
          </p>
        </div>
        <Badge variant="outline">Belum disimpan · belum terlihat member</Badge>
      </div>

      {preview.warnings.length > 0 && (
        <ul className="mt-3 space-y-1 rounded-xl border border-amber-300/60 bg-amber-50 p-3 text-xs text-amber-950">
          {preview.warnings.map((warning) => (
            <li key={warning}>⚠ {warning}</li>
          ))}
        </ul>
      )}

      <p className="mt-4 text-sm" aria-live="polite">
        {selectedName
          ? `${selectedName.nickname || selectedName.displayName} dipilih. Ketuk pemain dari team lain untuk menukar.`
          : "Untuk menukar: ketuk satu pemain, lalu ketuk pemain dari team lain. Role dihitung ulang di server."}
      </p>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {preview.teams.map((team) => (
          <article
            key={team.teamIndex}
            className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--surface)]"
          >
            <header className="flex items-center gap-3 border-b border-[var(--line)] p-3">
              <TeamLogo team={team.teamIdentity} size="md" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{team.teamName}</span>
                <span className="mt-0.5 block text-xs text-[var(--ink-muted)]">
                  {team.players.length} pemain · selisih{" "}
                  {team.scoreGapFromAverage.toLocaleString("id-ID")} dari rata-rata
                </span>
              </span>
            </header>
            <ul className="space-y-1 p-2">
              {team.players.map((player) => {
                const selected = player.playerId === selectedId;
                return (
                  <li key={player.playerId}>
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={() => tap(player.playerId)}
                      disabled={loading || saving}
                      className={`grid min-h-11 w-full grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--action)] disabled:opacity-60 ${
                        selected
                          ? "bg-[var(--action)]/15 ring-2 ring-[var(--action)]"
                          : "bg-[var(--surface-frame)] hover:bg-[var(--line)]"
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">
                          {player.nickname || player.displayName}
                        </span>
                        <span className="block truncate text-[var(--ink-muted)]">
                          {player.rank}
                          {player.rankStars > 0 ? ` · ${player.rankStars}★` : ""}
                        </span>
                      </span>
                      <span className="self-center rounded-full border border-[var(--line)] bg-[var(--surface)] px-2 py-1 font-semibold">
                        {player.assignedRole}
                        {player.fallbackUsed ? " · alt" : ""}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </article>
        ))}
      </div>

      <div className="mt-4 flex flex-col-reverse gap-2 border-t border-[var(--line)] pt-4 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onCancel} disabled={saving}>
          Buang draft
        </Button>
        {onRandomize && (
          <Button variant="outline" onClick={onRandomize} disabled={saving || loading}>
            Acak team
          </Button>
        )}
        <Button onClick={onApprove} disabled={saving || loading}>
          {saving ? "Menyimpan…" : "Simpan pembagian team"}
        </Button>
      </div>
    </section>
  );
}
