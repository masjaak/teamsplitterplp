import { useState } from "react";
import { toast } from "sonner";
import { optimizeLogoImage } from "@/lib/compress-image";
import { uploadCommunityImage } from "@/lib/community-image-upload";
import { extractErrorMessage } from "@/lib/errors";
import { generateTeamLogoUploadUrl } from "@/lib/tournaments";
import { Crown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminNote } from "@/features/admin/shared/AdminPage";
import { draftPublishBlockers } from "../../../../../convex/team_draft_rules";
import type { TeamGenerationPreview } from "./team-generation-types";
import {
  emptyDraft,
  moveDraftPlayer,
  randomDraft,
  swapDraftPlayers,
  toggleCaptain,
  type DraftTeam,
} from "./team-draft-ops";

type PlayerInfo = TeamGenerationPreview["teams"][number]["players"][number];

/**
 * Team Splitter draft. Admin-only and freely editable: incomplete teams and an unassigned pool
 * are fine. Tap a player, then a team ("Pindahkan ke …"), the pool, or another player (swap).
 * Publishing re-checks everything on the server and only then shows teams to members.
 */
export function TeamDraftBoard({
  preview,
  teamSize,
  initialTeams,
  busy,
  onSave,
  onPublish,
}: {
  preview: TeamGenerationPreview;
  teamSize: number;
  initialTeams?: DraftTeam[];
  busy: boolean;
  onSave: (teams: DraftTeam[]) => Promise<void>;
  onPublish: (teams: DraftTeam[]) => Promise<void>;
}) {
  const [teams, setTeams] = useState<DraftTeam[]>(initialTeams ?? emptyDraft(preview.teamCount));
  const [selected, setSelected] = useState("");
  // shortcut: previews exist only for logos uploaded in this session; saved ones show a label until publish.
  const [logoPreview, setLogoPreview] = useState<Record<number, string>>({});
  const [uploadingTeam, setUploadingTeam] = useState<number | null>(null);

  async function pickLogo(teamIndex: number, picked: File | undefined) {
    if (!picked) return;
    setUploadingTeam(teamIndex);
    try {
      const file = await optimizeLogoImage(picked);
      const storageId = await uploadCommunityImage(file, generateTeamLogoUploadUrl);
      setTeams((current) =>
        current.map((t) => (t.teamIndex === teamIndex ? { ...t, logoStorageId: storageId } : t)),
      );
      setLogoPreview((current) => ({ ...current, [teamIndex]: URL.createObjectURL(file) }));
    } catch (error) {
      // The previous logo stays on the team, so a failed retry loses nothing.
      toast.error(extractErrorMessage(error, "Upload logo team gagal. Coba lagi."));
    } finally {
      setUploadingTeam(null);
    }
  }

  const players = new Map<string, PlayerInfo>(
    preview.teams.flatMap((team) => team.players.map((p) => [p.playerId, p] as const)),
  );
  const allIds = [...players.keys()];
  const assigned = new Set(teams.flatMap((team) => team.playerIds));
  const pool = allIds.filter((id) => !assigned.has(id));
  const blockers = draftPublishBlockers(teams, {
    teamCount: preview.teamCount,
    teamSize,
    eligiblePlayerIds: allIds,
  });
  const name = (id: string) => players.get(id)?.nickname || players.get(id)?.displayName || id;

  function tapPlayer(id: string) {
    if (!selected || selected === id) return setSelected(selected === id ? "" : id);
    setTeams(swapDraftPlayers(teams, selected, id));
    setSelected("");
  }
  function moveSelected(target: number | null) {
    setTeams(moveDraftPlayer(teams, selected, target));
    setSelected("");
  }
  const autoBalance = () =>
    setTeams(
      preview.teams.map((team) => ({
        teamIndex: team.teamIndex,
        playerIds: team.players.map((p) => p.playerId),
      })),
    );

  const chip = (id: string) => (
    <button
      type="button"
      aria-pressed={selected === id}
      onClick={() => tapPlayer(id)}
      className={`min-h-11 min-w-0 flex-1 rounded-lg px-2.5 py-2 text-left text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--action)] ${
        selected === id
          ? "bg-[var(--action)]/15 ring-2 ring-[var(--action)]"
          : "bg-[var(--surface-frame)]"
      }`}
    >
      <span className="block truncate font-semibold">{name(id)}</span>
      <span className="block truncate text-[var(--ink-muted)]">
        {players.get(id)?.rank} · {players.get(id)?.assignedRole}
      </span>
    </button>
  );

  return (
    <section
      aria-label="Draft pembagian team"
      className="mt-5 border-y border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-['PLP_Member_Display'] text-xl font-bold">Pembagian tim</h3>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            {preview.teamCount} team × {teamSize} · {assigned.size} dari {allIds.length} pemain
            sudah masuk team
          </p>
        </div>
        <Badge variant="outline">Draft · belum terlihat member</Badge>
      </div>

      <div className="mt-4">
        <AdminNote title="Preview belum dipublikasikan">
          Setiap pemain wajib masuk tepat satu team. Menyimpan draft tidak mengunci atau
          menerbitkan tim.
        </AdminNote>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={autoBalance} disabled={busy}>
          Auto Balance
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setTeams(randomDraft(allIds, preview.teamCount, teamSize))}
          disabled={busy}
        >
          Acak
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setTeams(emptyDraft(preview.teamCount))}
          disabled={busy}
        >
          Kosongkan
        </Button>
      </div>

      <p className="mt-3 text-sm" aria-live="polite">
        {selected
          ? `${name(selected)} dipilih. Ketuk team tujuan, pemain lain untuk menukar, atau pool untuk mengeluarkan.`
          : "Ketuk pemain untuk memindahkan atau menukar."}
      </p>

      <div className="mt-3 rounded-xl border border-dashed border-[var(--line-strong)] bg-[var(--surface)] p-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-semibold">Belum masuk team ({pool.length})</h4>
          {selected && assigned.has(selected) && (
            <Button size="sm" variant="ghost" onClick={() => moveSelected(null)}>
              Keluarkan ke pool
            </Button>
          )}
        </div>
        <div className="mt-2 grid gap-1 sm:grid-cols-2 xl:grid-cols-4">
          {pool.map((id) => (
            <div key={id} className="flex">
              {chip(id)}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {teams.map((team) => (
          <article
            key={team.teamIndex}
            className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2"
          >
            <Input
              aria-label={`Nama Team ${team.teamIndex}`}
              placeholder={`Team ${team.teamIndex} (nama otomatis)`}
              value={team.name ?? ""}
              maxLength={40}
              onChange={(e) =>
                setTeams(
                  teams.map((t) =>
                    t.teamIndex === team.teamIndex ? { ...t, name: e.target.value } : t,
                  ),
                )
              }
              className="soft-input"
            />
            <div className="mt-1 flex items-center justify-between gap-2 px-1">
              <p className="text-xs text-[var(--ink-muted)]">
                {team.playerIds.length}/{teamSize} pemain
              </p>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)]">
                {logoPreview[team.teamIndex] && (
                  <img
                    src={logoPreview[team.teamIndex]}
                    alt=""
                    className="size-6 rounded object-cover"
                  />
                )}
                {uploadingTeam === team.teamIndex
                  ? "Mengunggah…"
                  : team.logoStorageId
                    ? "Ganti logo"
                    : "Upload logo"}
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  aria-label={`Logo Team ${team.teamIndex}`}
                  disabled={uploadingTeam !== null}
                  onChange={(e) => {
                    void pickLogo(team.teamIndex, e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
            <ul className="mt-1 space-y-1">
              {team.playerIds.map((id) => (
                <li key={id} className="flex items-center gap-1">
                  {chip(id)}
                  <button
                    type="button"
                    aria-label={`Jadikan ${name(id)} kapten`}
                    aria-pressed={team.captainPlayerId === id}
                    onClick={() => setTeams(toggleCaptain(teams, team.teamIndex, id))}
                    className={`inline-flex size-11 shrink-0 items-center justify-center rounded-lg ${
                      team.captainPlayerId === id ? "text-amber-600" : "text-[var(--ink-muted)]"
                    }`}
                  >
                    <Crown className="size-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            {selected && !team.playerIds.includes(selected) && (
              <Button
                size="sm"
                variant="outline"
                className="mt-2 w-full"
                onClick={() => moveSelected(team.teamIndex)}
              >
                Pindahkan ke Team {team.teamIndex}
              </Button>
            )}
          </article>
        ))}
      </div>

      {blockers.length > 0 && (
        <ul className="mt-4 space-y-1 rounded-xl border border-amber-300/60 bg-amber-50 p-3 text-xs text-amber-950">
          {blockers.map((blocker) => (
            <li key={blocker}>{blocker}</li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex flex-col-reverse gap-2 border-t border-[var(--line)] pt-4 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={() => void onSave(teams)} disabled={busy}>
          Simpan draft
        </Button>
        <Button onClick={() => void onPublish(teams)} disabled={busy || blockers.length > 0}>
          Publikasikan team
        </Button>
      </div>
    </section>
  );
}
