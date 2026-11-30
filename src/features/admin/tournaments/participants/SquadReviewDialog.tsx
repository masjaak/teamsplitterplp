import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { InviteNote, rosterConflicts, type SquadRow } from "./squadReviewModel";

export type Decision = "approve" | "reject" | "hold" | "resume";
export type DialogDecision = Exclude<Decision, "resume">;
export type ReviewExtra = { reason?: string; confirmPending?: boolean };

const COPY: Record<DialogDecision, { title: string; confirm: string; description: string }> = {
  approve: {
    title: "Setujui",
    confirm: "Konfirmasi persetujuan",
    description:
      "Squad menjadi peserta resmi dan memakai satu slot kompetisi. PIC dan pemain akan menerima pemberitahuan.",
  },
  hold: {
    title: "Tahan",
    confirm: "Konfirmasi penahanan",
    description:
      "Roster dan respons undangan disimpan. Squad keluar dari kuota disetujui sampai dilanjutkan. PIC diberi tahu.",
  },
  reject: {
    title: "Tolak",
    confirm: "Konfirmasi penolakan",
    description:
      "Riwayat pendaftaran disimpan dan slot dilepas. Pemain diberi tahu dan PIC bisa memperbaiki roster.",
  },
};

export function SquadReviewDialog(props: {
  row: SquadRow;
  decision: DialogDecision;
  busy: boolean;
  full: boolean;
  onClose: () => void;
  onConfirm: (extra: ReviewExtra) => void;
}) {
  const { row, decision } = props;
  const [note, setNote] = useState("");
  const reason = note.trim();
  const approving = decision === "approve";
  const conflicts = approving ? rosterConflicts(row, props.full) : [];
  const confirmPending = approving && row.readiness?.ready === false;
  const blocked = approving ? conflicts.length > 0 : !reason;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !props.busy) props.onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {COPY[decision].title} {row.name}
          </DialogTitle>
          <DialogDescription>{COPY[decision].description}</DialogDescription>
        </DialogHeader>
        <p>PIC: {row.captain?.ingameNickname ?? "-"}</p>
        <ul className="space-y-2">
          {(["player", "substitute"] as const).flatMap((role) =>
            (role === "player" ? row.players : row.substitutes).map((member) => (
              <li key={member._id}>
                {member.ingameNickname} · {role === "player" ? "Utama" : "Cadangan"}
                <InviteNote row={row} id={member._id} role={role} />
              </li>
            )),
          )}
        </ul>
        {conflicts.length > 0 && (
          <div role="alert" className="rounded-xl border border-destructive p-3 text-sm">
            <p className="font-semibold">Belum bisa disetujui:</p>
            <ul className="list-inside list-disc">
              {conflicts.map((conflict) => (
                <li key={conflict}>{conflict}</li>
              ))}
            </ul>
          </div>
        )}
        {confirmPending && conflicts.length === 0 && (
          <p className="text-sm">
            Admin mengonfirmasi atas nama pemain yang masih menunggu. Ini dicatat sebagai konfirmasi
            Admin, bukan penerimaan oleh pemain.
          </p>
        )}
        <label htmlFor="squad-review-note">
          {approving ? "Catatan persetujuan (opsional)" : "Alasan"}
        </label>
        <Input
          id="squad-review-note"
          maxLength={300}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        <Button
          type="button"
          variant={decision === "reject" ? "destructive" : "default"}
          disabled={props.busy || blocked}
          onClick={() =>
            props.onConfirm({
              ...(reason ? { reason } : {}),
              ...(confirmPending ? { confirmPending: true } : {}),
            })
          }
        >
          {COPY[decision].confirm}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
