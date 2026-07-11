// Shared room-card status derivation. Used by:
//   - the homepage room list (decides pill + CTA per row)
//   - the room detail header (shows the same pill so users know
//     immediately whether they can still register)
//
// State machine:
//   Inputs:
//     - effective.effectiveStatus  ("Open" | "Closed")
//     - effective.reason           ("open" | "manual_closed" | "archived" |
//                                   "quota_full" | "deadline_passed" |
//                                   "match_started")
//     - isArchived                 (boolean — room.status === "Archived")
//
//   Output:
//     - kind: Open | Penuh | Tutup | Berjalan | Arsip
//     - cta:  "Masuk Room" | "Lihat Roster" | "Lihat Hasil"
//
//   Priority (top wins):
//     isArchived                 → Arsip      (Lihat Hasil)
//     reason === "finished"      → Selesai    (Lihat Hasil)
//     reason === "match_started" → Berjalan   (Lihat Roster)
//     reason === "quota_full"    → Penuh      (Lihat Roster)
//     effectiveStatus === Closed → Tutup      (Lihat Roster)
//     else                        → Open       (Masuk Room)

import type { EffectiveStatus } from "./roomTime";

export type RoomCardStatusKind =
  | "Open"
  | "Penuh"
  | "Tutup"
  | "Berjalan"
  | "Selesai"
  | "Arsip";

export type RoomCardCta = "Masuk Room" | "Lihat Roster" | "Lihat Hasil";

export type RoomCardStatus = {
  kind: RoomCardStatusKind;
  cta: RoomCardCta;
};

export function deriveCardStatus(
  eff: EffectiveStatus,
  isArchived: boolean,
): RoomCardStatus {
  if (isArchived) return { kind: "Arsip", cta: "Lihat Hasil" };
  if (eff.reason === "finished")
    return { kind: "Selesai", cta: "Lihat Hasil" };
  if (eff.reason === "match_started")
    return { kind: "Berjalan", cta: "Lihat Roster" };
  if (eff.reason === "quota_full")
    return { kind: "Penuh", cta: "Lihat Roster" };
  if (eff.effectiveStatus === "Closed")
    return { kind: "Tutup", cta: "Lihat Roster" };
  return { kind: "Open", cta: "Masuk Room" };
}

/**
 * Tailwind class string for the colored pill matching a status. Same
 * palette across homepage and room detail so the language is
 * consistent.
 */
export function statusBadgeClasses(kind: RoomCardStatusKind): string {
  switch (kind) {
    case "Open":
      return "bg-emerald-100 text-emerald-700 border-emerald-200";
    case "Penuh":
      return "bg-amber-100 text-amber-700 border-amber-200";
    case "Berjalan":
      return "bg-sky-100 text-sky-700 border-sky-200";
    case "Tutup":
      return "bg-slate-100 text-slate-600 border-slate-200";
    case "Selesai":
      return "bg-purple-100 text-purple-700 border-purple-200";
    case "Arsip":
      return "bg-zinc-100 text-zinc-500 border-zinc-200";
  }
}
