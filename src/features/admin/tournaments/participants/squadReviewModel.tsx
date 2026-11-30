type Member = { _id: string; ingameNickname: string };
export type SquadRow = {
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
const INVITE_NOTE: Record<string, string> = {
  accepted: "diterima",
  pending: "menunggu",
  rejected: "ditolak",
  expired: "kedaluwarsa",
};

export function InviteNote({ row, id, role }: { row: SquadRow; id: string; role: string }) {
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

// Mirrors the server guards that Admin approval can never override, so they show before the click.
export function rosterConflicts(row: SquadRow, full: boolean) {
  const members = [...row.players, ...row.substitutes];
  const latest = new Map(row.invitations?.map((invite) => [invite.profileId, invite.status]));
  const broken = members.flatMap((member) => {
    const status = latest.get(member._id);
    return status === "rejected" || status === "expired"
      ? [
          `${member.ingameNickname}: undangan ${INVITE_NOTE[status]}. Minta PIC kirim ulang atau ganti pemain.`,
        ]
      : [];
  });
  if (!broken.length && (row.readiness?.rejected || row.readiness?.expired))
    broken.push("Ada undangan roster yang ditolak, dibatalkan, atau kedaluwarsa.");
  if (row.disputedCount > 0)
    broken.push(`${row.disputedCount} laporan roster belum diselesaikan PIC.`);
  if (full) broken.push("Kuota squad sudah penuh.");
  return broken;
}
