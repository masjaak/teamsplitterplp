import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { extractErrorMessage } from "@/lib/errors";
import {
  applyTournamentSubstitution,
  previewTournamentSubstitution,
  type TournamentSubstitutionPreview,
} from "@/lib/tournaments";
import type { TournamentData } from "../model/types";

type Slot = {
  participantId: string;
  participantName: string;
  playerId: string;
  playerName: string;
  role?: string;
};
export function TournamentSubstitutionPanel({ data }: { data: TournamentData }) {
  const [participantId, setParticipantId] = useState("");
  const [outgoingId, setOutgoingId] = useState("");
  const [replacementId, setReplacementId] = useState("");
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<TournamentSubstitutionPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const slots = useMemo<Slot[]>(
    () =>
      data.tournament.participantMode === "team"
        ? data.teamCandidates
            .filter((team) => team.status === "selected" && team.participantId)
            .flatMap((team) =>
              (team.roster ?? []).flatMap((player) =>
                player.playerId
                  ? [
                      {
                        participantId: team.participantId!,
                        participantName: team.name,
                        playerId: player.playerId,
                        playerName: player.nickname || player.displayName,
                        role: player.assignedRole ?? undefined,
                      },
                    ]
                  : [],
              ),
            )
        : data.participants
            .filter(
              (row) =>
                row.status === "selected" && row.sourceType === "player" && row.sourcePlayerId,
            )
            .map((row) => ({
              participantId: row._id,
              participantName: row.displayName,
              playerId: row.sourcePlayerId!,
              playerName: row.displayName,
            })),
    [data],
  );
  const selectedSlots = slots.filter((slot) => slot.participantId === participantId);
  const waitlist = data.waitlistCandidates.filter((player) => player.eligible && player.isValid);
  async function review() {
    if (!participantId || !outgoingId || !replacementId || !reason.trim()) return;
    setBusy(true);
    setPreview(null);
    try {
      setPreview(
        await previewTournamentSubstitution({
          tournamentId: data.tournament._id,
          participantId,
          outgoingPlayerId: outgoingId,
          replacementPlayerId: replacementId,
          expectedRevision: data.tournament.revision,
          reason: reason.trim(),
        }),
      );
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal memeriksa substitusi."));
    } finally {
      setBusy(false);
    }
  }
  async function apply() {
    if (!preview || !preview.fingerprint || !reason.trim()) return;
    setBusy(true);
    try {
      await applyTournamentSubstitution({
        tournamentId: data.tournament._id,
        participantId,
        outgoingPlayerId: outgoingId,
        replacementPlayerId: replacementId,
        expectedRevision: preview.expectedRevision,
        fingerprint: preview.fingerprint,
        reason: reason.trim(),
        confirm: true,
      });
      toast.success(
        "Substitusi disimpan. Roster event diperbarui dan seluruh hasil match tetap tersimpan.",
      );
      setConfirmOpen(false);
      setPreview(null);
      setOutgoingId("");
      setReplacementId("");
      setReason("");
    } catch (error) {
      toast.error(
        extractErrorMessage(error, "Roster berubah. Periksa ulang substitusi sebelum menyimpan."),
      );
      setConfirmOpen(false);
    } finally {
      setBusy(false);
    }
  }
  if (
    data.tournament.registrationPolicy !== "solo_v2" ||
    data.tournament.rosterStatus !== "locked" ||
    data.tournament.status !== "ongoing"
  )
    return null;
  return (
    <section
      aria-label="Substitusi roster terkunci"
      className="space-y-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5"
    >
      <div>
        <h2 className="font-semibold">Substitusi pemain setelah roster lock</h2>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          Pilih peserta yang akan diganti dan kandidat waitlist. Roster diperiksa ulang, jadwal
          serta hasil match tidak diubah.
        </p>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="space-y-1 text-sm font-medium">
          <span>Peserta / team</span>
          <SoftSelect
            ariaLabel="Peserta / team"
            value={participantId || undefined}
            placeholder="Pilih peserta"
            onValueChange={(value) => {
              setParticipantId(value);
              setOutgoingId("");
              setPreview(null);
            }}
          >
            {[
              ...new Map(slots.map((slot) => [slot.participantId, slot.participantName])).entries(),
            ].map(([id, name]) => (
              <SoftSelectItem key={id} value={id}>
                {name}
              </SoftSelectItem>
            ))}
          </SoftSelect>
        </label>
        <label className="space-y-1 text-sm font-medium">
          <span>Pemain yang diganti</span>
          <SoftSelect
            ariaLabel="Pemain yang diganti"
            value={outgoingId || undefined}
            placeholder="Pilih pemain"
            onValueChange={(value) => {
              setOutgoingId(value);
              setPreview(null);
            }}
          >
            {selectedSlots.map((slot) => (
              <SoftSelectItem key={slot.playerId} value={slot.playerId}>
                {slot.playerName}
                {slot.role ? ` · ${slot.role}` : ""}
              </SoftSelectItem>
            ))}
          </SoftSelect>
        </label>
        <label className="space-y-1 text-sm font-medium">
          <span>Pemain pengganti dari waitlist</span>
          <SoftSelect
            ariaLabel="Pemain pengganti dari waitlist"
            value={replacementId || undefined}
            placeholder="Pilih kandidat"
            onValueChange={(value) => {
              setReplacementId(value);
              setPreview(null);
            }}
          >
            {waitlist.map((player) => (
              <SoftSelectItem key={player._id} value={player._id}>
                {player.nickname || player.name} · antrean {player.tournamentQueueOrder ?? "—"} ·{" "}
                {player.rank}
              </SoftSelectItem>
            ))}
          </SoftSelect>
        </label>
        <label className="space-y-1 text-sm font-medium">
          <span>Alasan substitusi</span>
          <Input
            aria-label="Alasan substitusi"
            value={reason}
            maxLength={500}
            onChange={(event) => {
              setReason(event.target.value);
              setPreview(null);
            }}
            placeholder="Contoh: pemain berhalangan hadir"
          />
        </label>
      </div>
      <Button
        variant="outline"
        onClick={() => void review()}
        disabled={busy || !participantId || !outgoingId || !replacementId || !reason.trim()}
      >
        {busy ? "Memeriksa…" : "Tinjau substitusi"}
      </Button>
      {preview && (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm">
          <p className="font-semibold">
            {preview.outgoingName} → {preview.replacementName} · {preview.assignedRole}
          </p>
          <p className="mt-1 text-[var(--ink-muted)]">
            {preview.rank}
            {preview.rankStars > 0 ? ` · ${preview.rankStars}★` : ""} · roster snapshot diperbarui ·
            hasil dan jadwal match dipertahankan
          </p>
          {preview.bypassesQueue && (
            <p role="note" className="mt-2 text-amber-900">
              Kandidat melewati urutan waitlist. Alasan akan dicatat di audit.
            </p>
          )}
          <Button className="mt-3" onClick={() => setConfirmOpen(true)}>
            Konfirmasi substitusi
          </Button>
        </div>
      )}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Konfirmasi substitusi</DialogTitle>
            <DialogDescription>
              {preview?.outgoingName} diganti oleh {preview?.replacementName}. Roster disimpan ke
              snapshot tournament; hasil dan jadwal yang ada tetap sama.
            </DialogDescription>
          </DialogHeader>
          <p className="rounded-lg bg-[var(--surface-frame)] p-3 text-sm">Alasan: {reason}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={busy}>
              Kembali
            </Button>
            <Button onClick={() => void apply()} disabled={busy}>
              {busy ? "Menyimpan…" : "Terapkan substitusi"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
