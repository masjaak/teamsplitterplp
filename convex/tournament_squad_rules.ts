import { ConvexError } from "convex/values";

// Squad registration state machine.
// pending  --approve--> approved   (admin, capacity-checked)
// pending  --reject---> rejected   (admin, reason required)
// any live --edit-----> pending    (captain change needs fresh review)
// approved --dispute--> pending    (a listed member reports wrong inclusion)
// live     --withdraw-> withdrawn  (terminal; captain may register anew)
export const SQUAD_STATUSES = ["pending", "approved", "rejected", "withdrawn"] as const;
export type SquadStatus = (typeof SQUAD_STATUSES)[number];
export type SquadEvent = "approve" | "reject" | "edit" | "dispute" | "withdraw";

const TRANSITIONS: Record<SquadStatus, Partial<Record<SquadEvent, SquadStatus>>> = {
  pending: {
    approve: "approved",
    reject: "rejected",
    edit: "pending",
    dispute: "pending",
    withdraw: "withdrawn",
  },
  approved: { edit: "pending", dispute: "pending", withdraw: "withdrawn", reject: "rejected" },
  rejected: { edit: "pending" },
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
