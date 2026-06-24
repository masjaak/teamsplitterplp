// Audit log row formatter — takes a Convex audit log document and
// produces a single human-readable line for the admin AuditLogPanel.
//
// Format:
//   "21.34 · <Actor> · <Human action> [· <target label>]"
//
// Pure / deterministic / no I/O / no Intl dependency. Time portion
// uses manual offset arithmetic against the WIB calendar so the
// audit panel reads consistently regardless of the operator's
// device timezone (admin coordination usually happens in WIB).

import { ADMIN_LABEL_DEFAULT } from "./admin-session";

export type AuditLogRow = {
  _id: string;
  roomId: string;
  action: string;
  actorLabel: string;
  targetType?: string;
  targetId?: string;
  targetLabel?: string;
  before?: string;
  after?: string;
  createdAt: number;
};

const ACTION_LABELS: Record<string, string> = {
  "room.create": "Buat Room",
  "team.split": "Split Team",
  "team.regenerate": "Acak Ulang Team",
  "team.reset": "Reset Teams",
  "player.status": "Ubah Status Player",
  "player.promote": "Promote Cadangan",
  "player.delete": "Hapus Player",
  "player.invalidate": "Mark Invalid",
  "player.restore_valid": "Mark Valid",
  "player.edit": "Edit Player",
  room_manual_player_added: "Tambah Player Manual",
  "match.result": "Update Hasil Match",
  "match.reset": "Reset Hasil Match",
  "match.mvp_set": "Set MVP",
  "match.mvp_clear": "Clear MVP",
};

function pad2(n: number): string {
  return n.toString().padStart(2, "0");
}

const WIB_OFFSET_MIN = 7 * 60;

function formatTimeWib(createdAt: number): string {
  // Manual offset arithmetic, same approach as `convex/roomTime.ts`
  // — keeps tests deterministic across CI environments.
  const t = new Date(createdAt + WIB_OFFSET_MIN * 60 * 1000);
  const hh = pad2(t.getUTCHours());
  const mm = pad2(t.getUTCMinutes());
  return `${hh}.${mm}`;
}

export function actionToLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

export function formatAuditLine(entry: AuditLogRow): string {
  const time = formatTimeWib(entry.createdAt);
  const actor = entry.actorLabel?.trim() || ADMIN_LABEL_DEFAULT;
  const action = actionToLabel(entry.action);
  const tail = entry.targetLabel ? ` · ${entry.targetLabel}` : "";
  return `${time} · ${actor} · ${action}${tail}`;
}
