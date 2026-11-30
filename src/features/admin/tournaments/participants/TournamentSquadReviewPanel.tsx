import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { adminMutation, getAdminToken } from "@/lib/admin-auth";
import { extractErrorMessage } from "@/lib/errors";

type Member = { _id: string; ingameNickname: string };
type SquadRow = {
  _id: string;
  name: string;
  status: "draft" | "pending" | "held" | "approved" | "rejected" | "withdrawn";
  consentModel?: "invitation" | "captain_confirmed";
  readiness?: {
    accepted: number;
    total: number;
    ready: boolean;
    rejected?: number;
    expired?: number;
  };
  invitations?: {
    profileId: string;
    role: string;
    status: string;
    confirmationSource?: string | null;
  }[];
  holdReason?: string;
  rejectionReason?: string;
  logoUrl: string | null;
  captain: Member | null;
  players: Member[];
  substitutes: Member[];
  disputedCount: number;
  submittedAt: number;
  group: string | null;
};
type SquadList = {
  capacity: number | null;
  approvedCount: number;
  pendingReviewCount?: number;
  awaitingMembersCount?: number;
  canReview: boolean;
  squads: SquadRow[];
};

const STATUS: Record<
  SquadRow["status"],
  { label: string; variant: "default" | "secondary" | "destructive" | "outline" }
> = {
  draft: { label: "Menunggu konfirmasi pemain", variant: "outline" },
  pending: { label: "Menunggu persetujuan Admin", variant: "secondary" },
  held: { label: "Ditahan", variant: "outline" },
  approved: { label: "Disetujui", variant: "default" },
  rejected: { label: "Ditolak", variant: "destructive" },
  withdrawn: { label: "Withdrawn", variant: "outline" },
};

export function TournamentSquadReviewPanel({ tournamentId }: { tournamentId: string }) {
  const adminToken = getAdminToken();
  const data = useQuery(
    anyApi.tournamentSquads.listAdmin,
    adminToken ? { adminToken, tournamentId: tournamentId as never } : "skip",
  ) as SquadList | undefined;
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | SquadRow["status"]>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [approval, setApproval] = useState<SquadRow | null>(null);
  const [approvalNote, setApprovalNote] = useState("");

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (data?.squads ?? []).filter(
      (row) =>
        (filter === "all" || row.status === filter) &&
        (!term ||
          row.name.toLowerCase().includes(term) ||
          row.captain?.ingameNickname.toLowerCase().includes(term)),
    );
  }, [data, search, filter]);

  if (data === undefined) {
    return <p className="text-sm text-[var(--ink-muted)]">Memuat squad…</p>;
  }

  async function review(
    squadId: string,
    decision: "approve" | "reject" | "hold" | "resume",
    confirmPending = false,
  ) {
    if (decision === "reject" && !reason.trim()) {
      toast.error("Isi alasan penolakan.");
      return;
    }
    if (decision === "hold" && !reason.trim()) {
      toast.error("Isi alasan penahanan.");
      return;
    }
    const note = decision === "approve" ? approvalNote.trim() : reason.trim();
    if (confirmPending && !note) {
      toast.error("Isi catatan persetujuan admin.");
      return;
    }
    setBusy(true);
    try {
      await adminMutation(anyApi.tournamentSquads.review, {
        squadId,
        decision,
        reason: note || undefined,
        ...(confirmPending ? { confirmPending: true } : {}),
      });
      toast.success("Status squad diperbarui.");
      setApproval(null);
      setApprovalNote("");
      setReason("");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Review squad gagal."));
    } finally {
      setBusy(false);
    }
  }

  const full = data.capacity !== null && data.approvedCount >= data.capacity;

  return (
    <section className="space-y-4" aria-label="Squad terdaftar">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Squad terdaftar</h2>
          <p className="text-sm text-[var(--ink-muted)]">
            Approved {data.approvedCount}
            {data.capacity !== null ? ` / ${data.capacity}` : ""} · pending review{" "}
            {data.pendingReviewCount ?? 0} · menunggu konfirmasi pemain{" "}
            {data.awaitingMembersCount ?? 0}
            {data.capacity !== null
              ? ` · sisa ${Math.max(0, data.capacity - data.approvedCount)} slot`
              : ""}
            . Hanya squad approved yang masuk group stage.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label="Cari squad atau kapten"
            placeholder="Cari squad / kapten"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="w-56"
          />
          <div className="w-44">
            <SoftSelect value={filter} onValueChange={(value) => setFilter(value as typeof filter)}>
              <SoftSelectItem value="all">Semua status</SoftSelectItem>
              {Object.entries(STATUS).map(([value, { label }]) => (
                <SoftSelectItem key={value} value={value}>
                  {label}
                </SoftSelectItem>
              ))}
            </SoftSelect>
          </div>
        </div>
      </div>
      {!data.canReview && (
        <p className="rounded-xl border border-[var(--line)] p-3 text-sm text-[var(--ink-muted)]">
          Review terkunci: turnamen sudah lewat tahap pendaftaran.
        </p>
      )}
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--line)] p-6 text-center text-sm text-[var(--ink-muted)]">
          {data.squads.length === 0
            ? "Belum ada squad yang mendaftar."
            : "Tidak ada squad yang cocok."}
        </p>
      ) : (
        <div className="relative overflow-x-auto rounded-2xl border border-[var(--line)]">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-[var(--surface-frame)] text-left text-xs uppercase text-[var(--ink-muted)]">
              <tr>
                <th className="p-3">Squad</th>
                <th className="p-3">Kapten</th>
                <th className="p-3">Roster</th>
                <th className="p-3">Status</th>
                <th className="p-3">Group</th>
                <th className="p-3">Daftar</th>
                <th className="p-3">
                  <span className="sr-only">Aksi</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <SquadTableRow
                  key={row._id}
                  row={row}
                  open={openId === row._id}
                  onToggle={() => setOpenId(openId === row._id ? null : row._id)}
                  canReview={data.canReview}
                  full={full}
                  busy={busy}
                  reason={reason}
                  onReason={setReason}
                  onReview={review}
                  onApprove={() => {
                    setApproval(row);
                    setApprovalNote("");
                  }}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog
        open={approval !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setApproval(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Setujui {approval?.name}</DialogTitle>
            <DialogDescription>
              Squad menjadi peserta resmi dan memakai satu slot kompetisi. PIC dan pemain akan
              menerima pemberitahuan.
            </DialogDescription>
          </DialogHeader>
          {approval && (
            <>
              <p>PIC: {approval.captain?.ingameNickname ?? "-"}</p>
              <ul className="space-y-2">
                {[...approval.players, ...approval.substitutes].map((member) => (
                  <li key={member._id}>
                    {member.ingameNickname} ·{" "}
                    {approval.players.includes(member) ? "Utama" : "Cadangan"}
                    <InviteNote
                      row={approval}
                      id={member._id}
                      role={approval.players.includes(member) ? "player" : "substitute"}
                    />
                  </li>
                ))}
              </ul>
              {!approval.readiness?.ready && (
                <p className="text-sm">
                  Admin mengonfirmasi atas nama pemain yang masih menunggu. Ini dicatat sebagai
                  konfirmasi Admin, bukan penerimaan oleh pemain. Undangan ditolak, dibatalkan, atau
                  kedaluwarsa harus diselesaikan terlebih dahulu.
                </p>
              )}
              <label htmlFor="squad-approval-note">Catatan persetujuan admin</label>
              <Input
                id="squad-approval-note"
                value={approvalNote}
                onChange={(e) => setApprovalNote(e.target.value)}
              />
              <Button
                disabled={busy || (!approval.readiness?.ready && !approvalNote.trim())}
                onClick={() => review(approval._id, "approve", !approval.readiness?.ready)}
              >
                Konfirmasi persetujuan
              </Button>
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function SquadTableRow(props: {
  row: SquadRow;
  open: boolean;
  onToggle: () => void;
  canReview: boolean;
  full: boolean;
  busy: boolean;
  reason: string;
  onReason: (value: string) => void;
  onReview: (squadId: string, decision: "approve" | "reject" | "hold" | "resume") => void;
  onApprove: () => void;
}) {
  const { row } = props;
  const status =
    row.status === "draft" && (row.readiness?.rejected || row.readiness?.expired)
      ? { label: "Perlu perbaikan roster", variant: "destructive" as const }
      : row.status === "draft" && row.readiness?.ready
        ? STATUS.pending
        : STATUS[row.status];
  return (
    <>
      <tr className="border-t border-[var(--line)] align-middle">
        <td className="p-3">
          <span className="flex items-center gap-3">
            {row.logoUrl ? (
              <img
                src={row.logoUrl}
                alt={`Logo ${row.name}`}
                width={36}
                height={36}
                className="size-9 rounded-lg border border-[var(--line)] object-contain"
              />
            ) : (
              <span className="grid size-9 place-items-center rounded-lg border border-[var(--line)] text-xs font-bold">
                {row.name.slice(0, 2).toUpperCase()}
              </span>
            )}
            <span className="font-semibold">{row.name}</span>
          </span>
        </td>
        <td className="p-3">{row.captain?.ingameNickname ?? "-"}</td>
        <td className="p-3">
          {row.players.length} utama · {row.substitutes.length} cadangan
        </td>
        <td className="p-3">
          <Badge variant={status.variant}>{status.label}</Badge>
          {row.readiness && (
            <p>
              {row.readiness.accepted}/{row.readiness.total} konfirmasi
            </p>
          )}
          {row.disputedCount > 0 && (
            <Badge variant="destructive" className="ml-1">
              {row.disputedCount} laporan roster
            </Badge>
          )}
        </td>
        <td className="p-3">{row.group ?? "-"}</td>
        <td className="p-3 tabular-nums">
          {new Date(row.submittedAt).toLocaleString("id-ID", {
            timeZone: "Asia/Jakarta",
            dateStyle: "short",
            timeStyle: "short",
          })}
        </td>
        <td className="p-3 text-right">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={props.onToggle}
            aria-expanded={props.open}
          >
            {props.open ? "Tutup" : "Detail"}
          </Button>
        </td>
      </tr>
      {props.open && (
        <tr className="bg-[var(--surface-frame)]">
          <td colSpan={7} className="space-y-3 p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="text-xs font-semibold uppercase text-[var(--ink-muted)]">
                  Pemain utama
                </p>
                <ul className="mt-1 list-inside list-disc">
                  {row.players.map((member) => (
                    <li key={member._id}>
                      {member.ingameNickname}
                      <InviteNote row={row} id={member._id} role="player" />
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-[var(--ink-muted)]">Cadangan</p>
                {row.substitutes.length === 0 ? (
                  <p className="mt-1 text-[var(--ink-muted)]">Tidak ada</p>
                ) : (
                  <ul className="mt-1 list-inside list-disc">
                    {row.substitutes.map((member) => (
                      <li key={member._id}>
                        {member.ingameNickname}
                        <InviteNote row={row} id={member._id} role="substitute" />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <p className="text-sm text-[var(--ink-muted)]">
              {row.consentModel === "captain_confirmed"
                ? "Pendaftaran lama: persetujuan dikonfirmasi kapten (tanpa undangan)."
                : row.readiness
                  ? `${row.readiness.accepted} dari ${row.readiness.total} konfirmasi efektif.`
                  : null}
            </p>
            {row.rejectionReason && (
              <p className="text-sm">Alasan penolakan: {row.rejectionReason}</p>
            )}
            {row.holdReason && <p>Alasan ditahan: {row.holdReason}</p>}
            {props.canReview && ["draft", "pending", "approved", "held"].includes(row.status) && (
              <div className="flex flex-wrap items-center gap-2">
                {row.status !== "approved" && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={props.busy || props.full}
                    title={props.full ? "Kuota squad sudah penuh" : undefined}
                    onClick={props.onApprove}
                  >
                    Approve
                  </Button>
                )}
                {row.status === "held" ? (
                  <Button disabled={props.busy} onClick={() => props.onReview(row._id, "resume")}>
                    Lanjutkan review
                  </Button>
                ) : (
                  <Button
                    disabled={props.busy}
                    variant="outline"
                    onClick={() => props.onReview(row._id, "hold")}
                  >
                    Hold
                  </Button>
                )}
                <Input
                  aria-label={`Alasan penolakan ${row.name}`}
                  placeholder="Alasan penolakan / penahanan"
                  value={props.reason}
                  onChange={(event) => props.onReason(event.target.value)}
                  className="w-64"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={props.busy}
                  onClick={() => props.onReview(row._id, "reject")}
                >
                  Reject
                </Button>
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  );
}

const INVITE_NOTE: Record<string, string> = {
  accepted: "diterima",
  pending: "menunggu",
  rejected: "ditolak",
  expired: "kedaluwarsa",
};

function InviteNote({ row, id, role }: { row: SquadRow; id: string; role: string }) {
  const invite = [...(row.invitations ?? [])]
    .reverse()
    .find((item) => item.profileId === id && item.role === role);
  if (!invite) return null;
  if (invite.confirmationSource === "admin")
    return <span className="text-[var(--ink-muted)]"> · dikonfirmasi Admin</span>;
  return (
    <span className="text-[var(--ink-muted)]">
      {" "}
      · {INVITE_NOTE[invite.status] ?? invite.status}
    </span>
  );
}
