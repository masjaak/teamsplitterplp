import { TournamentCapacityEditor } from "../components/TournamentCapacityEditor";
import { useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import type { Id } from "../../../../../convex/_generated/dataModel";
import { Archive, Clipboard, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { extractErrorMessage } from "@/lib/errors";
import { isoToLocalInput, localInputToIso } from "@/lib/match-schedule";
import {
  deleteTournamentRoom,
  transitionTournament,
  updateTournamentSettings,
} from "@/lib/tournaments";
import { copyTournamentLink } from "../adapters/copyTournamentLink";
import { TournamentField } from "../components/TournamentField";
import { formatTournamentLabel } from "../model/labels";
import type { TournamentData } from "../model/types";

export function TournamentSettingsTab({
  data,
  adminToken,
}: {
  data: TournamentData;
  adminToken: string;
}) {
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(data.tournament.name);
  const [timezone, setTimezone] = useState(data.room.timezoneLabel ?? "WIB");
  const [matchAt, setMatchAt] = useState(
    isoToLocalInput(data.room.matchAt, data.room.timezoneLabel),
  );
  const [deadlineAt, setDeadlineAt] = useState(
    isoToLocalInput(data.room.registrationDeadlineAt, data.room.timezoneLabel),
  );
  const deletePreview = useQuery(anyApi.tournaments.previewPermanentDelete, {
    adminToken,
    tournamentId: data.tournament._id as Id<"tournaments">,
  }) as
    | {
        canDelete: boolean;
        requiresCascadeConfirmation: boolean;
        blockers: string[];
        warnings: string[];
        previewToken: string;
        counts: {
          preservedRegistrations: number;
          tournamentParticipants: number;
          teamInstances: number;
          rosterMemberships: number;
          tournamentStages: number;
          tournamentMatches: number;
          results: number;
        };
        willDelete: Record<string, number>;
        preserved: Record<string, number>;
      }
    | undefined;

  async function saveSettings() {
    setBusy(true);
    try {
      await updateTournamentSettings({
        tournamentId: data.tournament._id,
        name,
        matchAt: localInputToIso(matchAt, timezone),
        registrationDeadlineAt: localInputToIso(deadlineAt, timezone),
        timezoneLabel: timezone,
      });
      toast.success("Metadata dan jadwal tournament disimpan.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal menyimpan metadata tournament."));
    } finally {
      setBusy(false);
    }
  }

  async function archive() {
    if (
      !window.confirm(
        "Archive tournament ini? Data room, participant, bracket, dan match tidak akan dihapus.",
      )
    )
      return;
    setBusy(true);
    try {
      await transitionTournament(data.tournament._id, "archive");
      toast.success("Tournament diarsipkan.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal archive tournament."));
    } finally {
      setBusy(false);
    }
  }

  async function permanentDelete() {
    if (!deletePreview?.canDelete) return;
    const confirmation = window.prompt(
      `Hapus Tournament Instance "${data.tournament.name}"? Registration Room dan pendaftar tetap disimpan. Ketik kode room: ${data.room.roomCode}`,
    );
    if (confirmation?.trim() !== data.room.roomCode) return;
    setBusy(true);
    try {
      await deleteTournamentRoom(data.tournament._id, deletePreview.previewToken);
      toast.success("Tournament instance dihapus. Room dan registration tetap disimpan.");
      window.location.assign("/admin/tournaments");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal menghapus tournament room."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
        <h2 className="font-semibold">Tournament Settings</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <TournamentField label="Nama tournament" className="sm:col-span-2">
            <Input value={name} onChange={(event) => setName(event.target.value)} />
          </TournamentField>
          <TournamentField label="Tanggal & jam pertandingan">
            <Input
              type="datetime-local"
              value={matchAt}
              onChange={(event) => setMatchAt(event.target.value)}
            />
          </TournamentField>
          <TournamentField label="Deadline registration / auto-close">
            <Input
              type="datetime-local"
              value={deadlineAt}
              onChange={(event) => setDeadlineAt(event.target.value)}
            />
          </TournamentField>
          <TournamentField label="Zona waktu">
            <SoftSelect value={timezone} onValueChange={setTimezone}>
              <SoftSelectItem value="WIB">WIB (UTC+7)</SoftSelectItem>
              <SoftSelectItem value="WITA">WITA (UTC+8)</SoftSelectItem>
              <SoftSelectItem value="WIT">WIT (UTC+9)</SoftSelectItem>
            </SoftSelect>
          </TournamentField>
          <div className="flex items-end">
            <Button onClick={saveSettings} disabled={busy || !name || !matchAt || !deadlineAt}>
              <Save /> Simpan Metadata & Jadwal
            </Button>
          </div>
        </div>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2">
          {[
            ["Participant mode", data.tournament.participantMode],
            ["Team size", data.tournament.teamSize],
            ["Format preset", formatTournamentLabel(data.tournament.formatPreset)],
            ["Revision", data.tournament.revision],
            ["Room code", data.room.roomCode],
            ["Room status", data.room.status],
          ].map(([term, value]) => (
            <div key={term} className="rounded-xl bg-[var(--surface-frame)] p-3">
              <dt className="text-xs text-[var(--ink-muted)]">{term}</dt>
              <dd className="mt-1 font-semibold capitalize">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <Button
            variant="outline"
            onClick={() => void copyTournamentLink(`/room/${data.room.roomCode}`)}
          >
            <Clipboard /> Salin Registration Link
          </Button>
          <Button
            variant="outline"
            onClick={() => void copyTournamentLink(`/tournament/${data.tournament._id}`)}
          >
            <Clipboard /> Salin Tournament Link
          </Button>
        </div>
      </section>
      <TournamentCapacityEditor data={data} />
      <section className="rounded-2xl border border-destructive/30 bg-[var(--surface)] p-5">
        <h2 className="font-semibold text-destructive">Danger Zone</h2>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          Archive menyimpan data. Hapus permanen hanya menghapus Tournament Instance tanpa menghapus
          Registration Room atau pendaftar.
        </p>
        {data.tournament.status !== "archived" && (
          <div className="mt-4 border-t border-[var(--line)] pt-4">
            <Button variant="destructive" onClick={archive} disabled={busy}>
              <Archive /> Archive Tournament Instance
            </Button>
          </div>
        )}
        {deletePreview?.counts && (
          <div className="mt-4 rounded-xl border border-[var(--line)] p-4 text-sm">
            <p className="font-semibold">Preview penghapusan</p>
            <p className="mt-1 font-medium">Akan dihapus</p>
            <p className="mt-1 text-[var(--ink-muted)]">
              Tournament · {deletePreview.counts.tournamentParticipants} participant ·{" "}
              {deletePreview.counts.teamInstances} team · {deletePreview.counts.rosterMemberships}{" "}
              roster member · {deletePreview.counts.tournamentStages} stage ·{" "}
              {deletePreview.counts.tournamentMatches} match
            </p>
            <p className="mt-3 font-medium">Tetap disimpan</p>
            <p className="mt-1 text-[var(--ink-muted)]">
              Registration Room · {deletePreview.preserved.registrations} pendaftar ·{" "}
              {deletePreview.preserved.memberProfiles} member profiles ·{" "}
              {deletePreview.preserved.globalTeamCatalog} global Team Catalog
            </p>
            {deletePreview.blockers.length > 0 ? (
              <p className="mt-3 text-destructive">{deletePreview.blockers[0]}</p>
            ) : (
              <Button
                variant="destructive"
                className="mt-4"
                onClick={() => void permanentDelete()}
                disabled={busy}
              >
                <Trash2 /> Hapus Permanen
              </Button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
