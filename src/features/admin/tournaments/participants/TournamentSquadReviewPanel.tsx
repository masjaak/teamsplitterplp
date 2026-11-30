import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { adminMutation, getAdminToken } from "@/lib/admin-auth";
import { extractErrorMessage } from "@/lib/errors";

type Member = { _id: string; ingameNickname: string };
type SquadRow = {
  _id: string;
  name: string;
  status: "draft" | "pending" | "approved" | "rejected" | "withdrawn";
  consentModel?: "invitation" | "captain_confirmed";
  readiness?: { accepted: number; total: number; ready: boolean };
  invitations?: { profileId: string; role: string; status: string }[];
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
  pending: { label: "Pending review", variant: "secondary" },
  approved: { label: "Approved", variant: "default" },
  rejected: { label: "Rejected", variant: "destructive" },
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

  async function review(squadId: string, decision: "approve" | "reject") {
    if (decision === "reject" && !reason.trim()) {
      toast.error("Isi alasan penolakan.");
      return;
    }
    setBusy(true);
    try {
      await adminMutation(anyApi.tournamentSquads.review, {
        squadId,
        decision,
        reason: decision === "reject" ? reason.trim() : undefined,
      });
      toast.success(decision === "approve" ? "Squad disetujui." : "Squad ditolak.");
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
            {data.pendingReviewCount ?? 0} · menunggu konfirmasi pemain {data.awaitingMembersCount ?? 0}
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
        <div className="overflow-x-auto rounded-2xl border border-[var(--line)]">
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
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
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
  onReview: (squadId: string, decision: "approve" | "reject") => void;
}) {
  const { row } = props;
  const status = STATUS[row.status];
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
                  ? `${row.readiness.accepted} dari ${row.readiness.total} pemain menerima undangan.`
                  : null}
            </p>
            {row.rejectionReason && (
              <p className="text-sm">Alasan penolakan: {row.rejectionReason}</p>
            )}
            {props.canReview && (row.status === "pending" || row.status === "approved") && (
              <div className="flex flex-wrap items-center gap-2">
                {row.status === "pending" && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={props.busy || props.full}
                    title={props.full ? "Kuota squad sudah penuh" : undefined}
                    onClick={() => props.onReview(row._id, "approve")}
                  >
                    Approve
                  </Button>
                )}
                <Input
                  aria-label={`Alasan penolakan ${row.name}`}
                  placeholder="Alasan penolakan"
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
  const invite = row.invitations?.find((item) => item.profileId === id && item.role === role);
  if (!invite) return null;
  return <span className="text-[var(--ink-muted)]"> · {INVITE_NOTE[invite.status] ?? invite.status}</span>;
}
