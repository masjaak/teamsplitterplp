import { ConvexError } from "convex/values";

// Squad registration state machine.
// draft    --finalize--> pending   (automatic last acceptance; PIC compatibility retained)
// any live --invite----> draft     (roster/role change needs fresh member consent)
// draft|pending|held --approve--> approved (admin, pending-only consent override, all guards)
// draft|pending|held|approved --reject--> rejected (admin reason; approved requires no fixtures)
// draft|pending|approved --hold--> held (admin reason; approved requires no fixtures)
// held --resume--> draft|pending (pending only when ready and eligible)
// any live --edit-----> pending    (captain change needs fresh review)
// approved --dispute--> pending    (a listed member reports wrong inclusion)
// live     --withdraw-> withdrawn  (terminal; captain may register anew)
// "Ready to submit" is derived (squadReadiness); "roster locked" is derived from tournament status.
export const SQUAD_STATUSES = [
  "draft",
  "pending",
  "held",
  "approved",
  "rejected",
  "withdrawn",
] as const;
export type SquadStatus = (typeof SQUAD_STATUSES)[number];
export type SquadEvent =
  | "approve"
  | "reject"
  | "edit"
  | "dispute"
  | "withdraw"
  | "invite"
  | "finalize"
  | "hold"
  | "resume";

const TRANSITIONS: Record<SquadStatus, Partial<Record<SquadEvent, SquadStatus>>> = {
  draft: {
    edit: "draft",
    invite: "draft",
    finalize: "pending",
    withdraw: "withdrawn",
    approve: "approved",
    reject: "rejected",
    hold: "held",
  },
  pending: {
    invite: "draft",
    approve: "approved",
    reject: "rejected",
    edit: "pending",
    dispute: "pending",
    withdraw: "withdrawn",
    hold: "held",
    finalize: "pending",
  },
  held: { resume: "draft", approve: "approved", reject: "rejected", withdraw: "withdrawn" },
  approved: {
    invite: "draft",
    edit: "pending",
    dispute: "pending",
    withdraw: "withdrawn",
    reject: "rejected",
    hold: "held",
  },
  rejected: { edit: "pending", invite: "draft" },
  withdrawn: {},
};

export function nextSquadStatus(status: SquadStatus, event: SquadEvent): SquadStatus {
  const next = TRANSITIONS[status]?.[event];
  if (!next) throw new ConvexError(`Squad berstatus ${status} tidak bisa ${event}.`);
  return next;
}

export type SquadRules = { activePlayers: number; maxSubstitutes: number };
export const DEFAULT_SQUAD_RULES: SquadRules = { activePlayers: 5, maxSubstitutes: 2 };

export function normalizeSquadName(value: string): { name: string; key: string } {
  const name = value.replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > 32) {
    throw new ConvexError("Nama squad harus 2 sampai 32 karakter.");
  }
  if (!/^[\p{L}\p{N} .'&_-]+$/u.test(name)) {
    throw new ConvexError("Nama squad hanya boleh huruf, angka, spasi dan . ' & _ -");
  }
  return { name, key: name.toLowerCase() };
}

export function validateSquadRoster(players: string[], substitutes: string[], rules: SquadRules) {
  if (players.length !== rules.activePlayers) {
    throw new ConvexError(`Squad harus punya tepat ${rules.activePlayers} pemain utama.`);
  }
  if (substitutes.length > rules.maxSubstitutes) {
    throw new ConvexError(`Maksimal ${rules.maxSubstitutes} pemain cadangan.`);
  }
  const all = [...players, ...substitutes];
  if (new Set(all).size !== all.length) {
    throw new ConvexError("Pemain tidak boleh dipilih dua kali.");
  }
}

// Invitation state machine (one invitation per roster member, embedded in the squad doc).
// pending  --accept--> accepted   (invited member only)
// pending|accepted --reject--> rejected (member declines or leaves before lock)
// any non-revoked --revoke--> revoked (PIC removes the member or changes their role)
// pending past expiresAt reads as expired (derived; no job needed). Same-status repeats are no-ops.
export const INVITE_STATUSES = ["pending", "accepted", "rejected", "revoked", "expired"] as const;
export type InviteStatus = (typeof INVITE_STATUSES)[number];
export type InviteEvent = "accept" | "reject" | "revoke";
export type InviteRole = "player" | "substitute";
export type SquadInvitation = {
  profileId: string;
  role: InviteRole;
  status: InviteStatus;
  invitedAt: number;
  expiresAt: number;
  respondedAt?: number;
  notifiedAt?: number;
  confirmationSource?: "member" | "admin";
  adminConfirmedAt?: number;
};

const INVITE_TRANSITIONS: Record<InviteStatus, Partial<Record<InviteEvent, InviteStatus>>> = {
  pending: { accept: "accepted", reject: "rejected", revoke: "revoked" },
  accepted: { accept: "accepted", reject: "rejected", revoke: "revoked" },
  rejected: { reject: "rejected", revoke: "revoked" },
  revoked: {},
  expired: { revoke: "revoked" },
};

const INVITE_ERRORS: Partial<Record<InviteStatus, string>> = {
  rejected: "Undangan sudah lu tolak. Minta PIC mengundang ulang.",
  revoked: "Undangan ini sudah dibatalkan PIC.",
  expired: "Undangan ini sudah kedaluwarsa.",
};

export function nextInviteStatus(status: InviteStatus, event: InviteEvent): InviteStatus {
  const next = INVITE_TRANSITIONS[status]?.[event];
  if (!next) throw new ConvexError(INVITE_ERRORS[status] ?? `Undangan tidak bisa ${event}.`);
  return next;
}

export function effectiveInviteStatus(
  invite: Pick<SquadInvitation, "status" | "expiresAt">,
  now: number,
): InviteStatus {
  if (
    invite.status === "pending" &&
    "adminConfirmedAt" in invite &&
    invite.adminConfirmedAt !== undefined
  )
    return "accepted";
  return invite.status === "pending" && now > invite.expiresAt ? "expired" : invite.status;
}

export function squadReadiness(
  squad: { playerProfileIds: string[]; substituteProfileIds: string[] },
  invitations: SquadInvitation[],
  now: number,
) {
  const counts = { accepted: 0, pending: 0, rejected: 0, expired: 0 };
  const roster: [string, InviteRole][] = [
    ...squad.playerProfileIds.map((id) => [String(id), "player"] as [string, InviteRole]),
    ...squad.substituteProfileIds.map((id) => [String(id), "substitute"] as [string, InviteRole]),
  ];
  for (const [id, role] of roster) {
    const invite = [...invitations]
      .reverse()
      .find((row) => String(row.profileId) === id && row.role === role);
    const status = invite ? effectiveInviteStatus(invite, now) : "pending";
    if (status === "accepted") counts.accepted++;
    else if (status === "rejected" || status === "revoked") counts.rejected++;
    else if (status === "expired") counts.expired++;
    else counts.pending++;
  }
  return { ...counts, total: roster.length, ready: counts.accepted === roster.length };
}
