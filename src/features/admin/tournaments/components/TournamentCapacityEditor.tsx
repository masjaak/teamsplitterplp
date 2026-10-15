import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  applyTournamentCapacityChange,
  previewTournamentCapacityChange,
  type TournamentCapacityPreview,
} from "@/lib/tournaments";
import type { TournamentData } from "../model/types";

export function TournamentCapacityEditor({ data }: { data: TournamentData }) {
  const isTeam = data.tournament.participantMode === "team";
  const currentCapacity = isTeam
    ? Math.floor(data.room.maxPlayers / data.tournament.teamSize)
    : data.room.maxPlayers;
  const [capacity, setCapacity] = useState(String(currentCapacity));
  const [preview, setPreview] = useState<TournamentCapacityPreview | null>(null);
  const [reason, setReason] = useState("");
  const [previewing, setPreviewing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  async function review() {
    setPreviewing(true);
    setPreview(null);
    try {
      setPreview(
        await previewTournamentCapacityChange({
          tournamentId: data.tournament._id,
          capacity: Number(capacity),
          expectedRevision: data.tournament.revision,
        }),
      );
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal memeriksa kapasitas."));
    } finally {
      setPreviewing(false);
    }
  }
  async function apply() {
    if (!preview?.canApply || !reason.trim()) return;
    setSaving(true);
    try {
      await applyTournamentCapacityChange({
        tournamentId: data.tournament._id,
        capacity: Number(capacity),
        expectedRevision: preview.expectedRevision,
        fingerprint: preview.fingerprint,
        confirm: true,
        reason: reason.trim(),
      });
      toast.success("Kapasitas event diperbarui. Pendaftar yang ada tetap tersimpan.");
      setPreview(null);
      setConfirmOpen(false);
      setReason("");
    } catch (error) {
      toast.error(
        extractErrorMessage(error, "Preview kapasitas berubah. Periksa ulang sebelum menyimpan."),
      );
      setConfirmOpen(false);
    } finally {
      setSaving(false);
    }
  }
  if (data.tournament.registrationPolicy !== "solo_v2") return null;
  return (
    <section
      className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5"
      aria-label="Ubah kapasitas tournament"
    >
      <div>
        <h2 className="font-semibold">Kapasitas peserta utama</h2>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          Pendaftar aktif tidak pernah dihapus oleh perubahan kapasitas. Waitlist tetap menunggu
          promosi manual.
        </p>
      </div>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="w-full space-y-1 text-sm font-medium sm:max-w-xs">
          <span>{isTeam ? "Jumlah tim" : "Jumlah peserta"}</span>
          <Input
            aria-label={isTeam ? "Jumlah tim" : "Jumlah peserta"}
            type="number"
            min={2}
            max={isTeam ? 40 : 256}
            step={1}
            value={capacity}
            onChange={(event) => {
              setCapacity(event.target.value);
              setPreview(null);
            }}
            disabled={saving}
          />
        </label>
        <p className="text-sm text-[var(--ink-muted)]">
          Kuota utama: {Number(capacity) * (isTeam ? 5 : 1)} {isTeam ? "pemain" : "entrant"}
        </p>
        <Button
          variant="outline"
          onClick={() => void review()}
          disabled={previewing || saving || Number(capacity) === currentCapacity}
        >
          {previewing ? "Memeriksa…" : "Tinjau perubahan kapasitas"}
        </Button>
      </div>
      {preview && (
        <div
          className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm"
          aria-live="polite"
        >
          <p className="font-semibold">
            Preview kapasitas · {preview.currentCapacity} → {preview.nextCapacity}{" "}
            {isTeam ? "tim" : "entrant"}
          </p>
          <p className="mt-2">
            {preview.mainRegistrationCount} main registrants · {preview.eligibleMainCount} memenuhi
            syarat
            {preview.waitlistCount !== undefined ? ` · ${preview.waitlistCount} menunggu` : ""}
          </p>
          <p className="mt-2 text-[var(--ink-muted)]">
            Tidak ada pendaftar yang akan dihapus atau dipromosikan otomatis.
          </p>
          {preview.willRequireTeamRegeneration && (
            <p className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950">
              Preview pembagian tim saat ini akan perlu dibuat ulang dan disetujui lagi sebelum
              roster lock.
            </p>
          )}
          {preview.blockers.length > 0 && (
            <ul className="mt-3 list-disc space-y-1 pl-5 text-[var(--danger)]">
              {preview.blockers.map((blocker) => (
                <li key={blocker}>{blocker}</li>
              ))}
            </ul>
          )}
          {preview.canApply && (
            <Button className="mt-4" onClick={() => setConfirmOpen(true)}>
              Konfirmasi perubahan kapasitas
            </Button>
          )}
        </div>
      )}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Konfirmasi perubahan kapasitas</DialogTitle>
            <DialogDescription>
              Kuota utama baru {preview?.targetPlayers} {isTeam ? "pemain" : "entrant"}. Pendaftar
              dan antrean yang ada tetap tersimpan.
            </DialogDescription>
          </DialogHeader>
          <label className="space-y-1 text-sm font-medium">
            <span>Alasan perubahan kapasitas</span>
            <Input
              aria-label="Alasan perubahan kapasitas"
              value={reason}
              maxLength={240}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={saving}>
              Kembali
            </Button>
            <Button onClick={() => void apply()} disabled={saving || !reason.trim()}>
              {saving ? "Menyimpan…" : "Terapkan kapasitas"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
