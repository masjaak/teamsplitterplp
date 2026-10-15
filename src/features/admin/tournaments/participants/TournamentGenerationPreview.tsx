import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { TeamLogo } from "@/components/ui/team-badge";
import type { TeamGenerationPreview } from "./team-generation-types";

export function TournamentGenerationPreview({
  preview,
  loading,
  saving,
  onSwapPlayers,
  onApprove,
  onCancel,
}: {
  preview: TeamGenerationPreview;
  loading: boolean;
  saving: boolean;
  onSwapPlayers: (firstPlayerId: string, secondPlayerId: string) => Promise<void>;
  onApprove: () => void;
  onCancel: () => void;
}) {
  const [firstPlayerId, setFirstPlayerId] = useState("");
  const [secondPlayerId, setSecondPlayerId] = useState("");
  useEffect(() => {
    setFirstPlayerId("");
    setSecondPlayerId("");
  }, [preview?.fingerprint]);

  const previewPlayers =
    preview?.teams.flatMap((team) =>
      team.players.map((player) => ({
        ...player,
        teamIndex: team.teamIndex,
        teamName: team.teamName,
      })),
    ) ?? [];
  const firstSelected = previewPlayers.find((player) => player.playerId === firstPlayerId);
  const secondSelected = previewPlayers.find((player) => player.playerId === secondPlayerId);
  const canSwap = Boolean(
    firstSelected && secondSelected && firstSelected.teamIndex !== secondSelected.teamIndex,
  );

  const onFirstPlayerChange = setFirstPlayerId;
  const onSecondPlayerChange = setSecondPlayerId;
  const onSwap = () => {
    if (firstPlayerId && secondPlayerId) void onSwapPlayers(firstPlayerId, secondPlayerId);
  };
  const players = preview.teams.flatMap((team) =>
    team.players.map((player) => ({
      ...player,
      teamIndex: team.teamIndex,
      teamName: team.teamName,
    })),
  );
  return (
    <section
      aria-label="Preview pembagian team"
      className="mt-5 rounded-2xl border border-[var(--action)]/30 bg-[var(--surface-frame)] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">Preview pembagian team</h3>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            {preview.teamCount} team · {preview.assignedPlayerCount} pemain · jarak score terbesar{" "}
            {preview.scoreGap.toLocaleString("id-ID")}
          </p>
        </div>
        <Badge variant="outline">Belum disimpan</Badge>
      </div>

      {preview.warnings.length > 0 && (
        <ul className="mt-3 space-y-1 rounded-xl border border-amber-300/60 bg-amber-50 p-3 text-xs text-amber-950">
          {preview.warnings.map((warning) => (
            <li key={warning}>⚠ {warning}</li>
          ))}
        </ul>
      )}

      <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
        <p className="text-sm font-semibold">Tukar pemain antar team</p>
        <p className="mt-1 text-xs text-[var(--ink-muted)]">
          Setiap perubahan dihitung ulang di server dan seluruh lima role harus tetap valid.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label className="space-y-1 text-xs font-medium">
            <span>Pemain pertama</span>
            <SoftSelect
              value={firstPlayerId || undefined}
              onValueChange={onFirstPlayerChange}
              placeholder="Pilih pemain"
            >
              {players.map((player) => (
                <SoftSelectItem key={player.playerId} value={player.playerId}>
                  {player.nickname} · {player.teamName}
                </SoftSelectItem>
              ))}
            </SoftSelect>
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span>Pemain kedua</span>
            <SoftSelect
              value={secondPlayerId || undefined}
              onValueChange={onSecondPlayerChange}
              placeholder="Pilih pemain"
            >
              {players.map((player) => (
                <SoftSelectItem key={player.playerId} value={player.playerId}>
                  {player.nickname} · {player.teamName}
                </SoftSelectItem>
              ))}
            </SoftSelect>
          </label>
          <Button variant="outline" onClick={onSwap} disabled={!canSwap || loading || saving}>
            Tukar
          </Button>
        </div>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {preview.teams.map((team) => (
          <details
            key={team.teamIndex}
            className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--surface)]"
          >
            <summary className="flex cursor-pointer list-none items-center gap-3 p-3">
              <TeamLogo team={team.teamIdentity} size="md" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{team.teamName}</span>
                <span className="mt-0.5 block text-xs text-[var(--ink-muted)]">
                  {team.players.length} pemain · Δ{" "}
                  {team.scoreGapFromAverage.toLocaleString("id-ID")}
                </span>
              </span>
              <span className="text-xs text-[var(--ink-muted)]">Lihat</span>
            </summary>
            <ul className="space-y-1 border-t border-[var(--line)] p-3">
              {team.players.map((player) => (
                <li
                  key={player.playerId}
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-lg bg-[var(--surface-frame)] px-2.5 py-2 text-xs"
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
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>

      <div className="mt-4 flex flex-col-reverse gap-2 border-t border-[var(--line)] pt-4 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onCancel} disabled={saving}>
          Batal preview
        </Button>
        <Button onClick={onApprove} disabled={saving || loading}>
          {saving ? "Menyimpan…" : "Setujui pembagian"}
        </Button>
      </div>
    </section>
  );
}
