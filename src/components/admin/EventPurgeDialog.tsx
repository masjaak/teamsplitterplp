import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { extractErrorMessage } from "@/lib/errors";
import { previewEventPurge, purgeEvent, type EventPurgePreview } from "@/lib/tournaments";

const COUNT_LABELS: Array<[string, string]> = [
  ["players", "Pendaftar individu"],
  ["squads", "Squad (termasuk undangan)"],
  ["participants", "Peserta turnamen"],
  ["matches", "Pertandingan"],
  ["stages", "Tahap turnamen"],
  ["tournaments", "Turnamen"],
  ["generations", "Draft tim"],
  ["brackets", "Bracket lama"],
];

/** Shows the real impact of purging a trashed test event, then purges it in one server call. */
export function EventPurgeDialog({
  roomId,
  onClose,
  onPurged,
}: {
  roomId: string;
  onClose: () => void;
  onPurged?: () => void;
}) {
  const [preview, setPreview] = useState<EventPurgePreview | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    previewEventPurge(roomId)
      .then(setPreview)
      .catch((error) => {
        toast.error(extractErrorMessage(error, "Gagal memuat ringkasan hapus."));
        onClose();
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per event; onClose is an inline prop
  }, [roomId]);

  async function confirm() {
    if (!preview || busy) return;
    setBusy(true);
    try {
      await purgeEvent(roomId, preview.previewToken);
      toast.success("Event uji dihapus permanen.");
      onPurged?.();
      onClose();
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal menghapus event uji."));
      setBusy(false);
    }
  }

  const rows = preview ? COUNT_LABELS.filter(([key]) => (preview.counts[key] ?? 0) > 0) : [];

  return (
    <AlertDialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <AlertDialogContent className="plp-admin bg-[var(--surface)] text-[var(--ink)]">
        <AlertDialogHeader>
          <AlertDialogTitle>Hapus permanen event uji</AlertDialogTitle>
          <AlertDialogDescription>
            {!preview
              ? "Memuat dampak penghapusan…"
              : (preview.blocker ??
                `"${preview.room.title}" (${preview.room.roomCode}) dan semua data di bawah ini dihapus dan tidak bisa dipulihkan. Akun dan profil member tetap aman.`)}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {preview && !preview.blocker && (
          <ul className="space-y-1 text-sm">
            {rows.length === 0 && (
              <li className="text-[var(--ink-muted)]">Tidak ada data terkait.</li>
            )}
            {rows.map(([key, label]) => (
              <li key={key} className="flex justify-between gap-4">
                <span>{label}</span>
                <span className="tabular-nums font-semibold">{preview.counts[key]}</span>
              </li>
            ))}
          </ul>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Batal</AlertDialogCancel>
          <AlertDialogAction
            disabled={!preview?.canPurge || busy}
            onClick={(event) => {
              event.preventDefault();
              void confirm();
            }}
            className="bg-red-600 text-white hover:bg-red-700"
          >
            {busy ? "Menghapus…" : "Hapus permanen"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
