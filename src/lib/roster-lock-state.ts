// Phase 7 — Roster lock state machine.
//
// Derives a single discriminated-union value from `(roomStatus,
// bracketStatus)` that says what operations are allowed on a room's
// player roster. Centralises the rule set so admin UI + server-side
// guards never disagree.
//
// State transitions (high-level):
//
//   Room=Open → "open"
//     ├─ members can self-register
//     ├─ admin can edit / delete / split / reset
//     └─ branched from any bracket status (draft is fine, others rare)
//
//   Room=Closed, bracket none|draft → "locked"
//     ├─ no new registrations
//     ├─ admin can still split / reset / edit (build phase)
//     └─ typical state right after deadline before tournament starts
//
//   Room=Closed, bracket=active → "active"
//     ├─ no registrations
//     ├─ admin CANNOT split or reset (would corrupt active bracket)
//     ├─ admin CAN substitute via the dedicated Ganti Pemain flow
//     └─ admin CAN edit player metadata (rank, role, status) lightly
//
//   Room=Closed, bracket=finished → "sealed"
//   Room=Archived, * → "sealed"
//     ├─ everything frozen
//     └─ historical record only

export type RoomStatus = "Open" | "Closed" | "Archived" | (string & {});
export type BracketStatus = "draft" | "active" | "finished" | (string & {});

export type RosterLockState =
  | {
      kind: "open";
      canRegister: true;
      canSplit: true;
      canReset: true;
      canEdit: true;
      canSubstitute: true;
      reason: string;
    }
  | {
      kind: "locked";
      canRegister: false;
      canSplit: true;
      canReset: true;
      canEdit: true;
      canSubstitute: true;
      reason: string;
    }
  | {
      kind: "active";
      canRegister: false;
      canSplit: false;
      canReset: false;
      canEdit: true;
      canSubstitute: true;
      reason: string;
    }
  | {
      kind: "sealed";
      canRegister: false;
      canSplit: false;
      canReset: false;
      canEdit: false;
      canSubstitute: false;
      reason: string;
    };

export type RosterLockInput = {
  roomStatus: RoomStatus;
  /** Bracket status — null/undefined when no bracket exists yet. */
  bracketStatus?: BracketStatus | null;
};

/**
 * Pure derivation. No side effects, no DB calls. Caller passes the
 * already-loaded room + bracket status.
 *
 * Normalises status strings to lowercase for comparison so callers
 * can pass Convex's capitalized form ("Open" / "Draft") directly.
 *
 * Defensive on unknown values: defaults to "sealed" so we never
 * silently allow a write through a malformed status string.
 */
export function deriveRosterLockState(
  input: RosterLockInput,
): RosterLockState {
  const roomStatusRaw = input.roomStatus;
  const roomStatus = (roomStatusRaw ?? "").toLowerCase();
  const bracketStatus = (input.bracketStatus ?? "").toLowerCase() || null;

  // Archived rooms are always sealed regardless of bracket.
  if (roomStatus === "archived") {
    return {
      kind: "sealed",
      canRegister: false,
      canSplit: false,
      canReset: false,
      canEdit: false,
      canSubstitute: false,
      reason: "Room sudah di-arsip.",
    };
  }

  // Bracket finished → sealed even if room still says Closed.
  if (bracketStatus === "finished") {
    return {
      kind: "sealed",
      canRegister: false,
      canSplit: false,
      canReset: false,
      canEdit: false,
      canSubstitute: false,
      reason: "Tournament selesai. Roster final.",
    };
  }

  // Bracket active → tournament running, only substitute allowed.
  if (bracketStatus === "active") {
    return {
      kind: "active",
      canRegister: false,
      canSplit: false,
      canReset: false,
      canEdit: true,
      canSubstitute: true,
      reason: "Tournament jalan. Hanya Ganti Pemain yang boleh.",
    };
  }

  // Room=Open → registration accepting.
  if (roomStatus === "open") {
    return {
      kind: "open",
      canRegister: true,
      canSplit: true,
      canReset: true,
      canEdit: true,
      canSubstitute: true,
      reason: "Pendaftaran dibuka.",
    };
  }

  // Room=Closed (with bracket none|draft) → locked but admin can still build.
  if (roomStatus === "closed") {
    return {
      kind: "locked",
      canRegister: false,
      canSplit: true,
      canReset: true,
      canEdit: true,
      canSubstitute: true,
      reason: "Pendaftaran tutup. Bracket belum dimulai.",
    };
  }

  // Defensive fallback for unknown roomStatus values.
  return {
    kind: "sealed",
    canRegister: false,
    canSplit: false,
    canReset: false,
    canEdit: false,
    canSubstitute: false,
    reason: `Status room tidak dikenal: ${roomStatusRaw}`,
  };
}

/**
 * UI-side rejection message for operations the lock state forbids.
 * Returns null when the operation is allowed; a string error
 * otherwise. Caller uses to show a toast / disable button tooltip.
 */
export function checkRosterOperation(
  state: RosterLockState,
  op: "register" | "split" | "reset" | "edit" | "substitute",
): string | null {
  switch (op) {
    case "register":
      return state.canRegister ? null : `Registrasi tidak diizinkan. ${state.reason}`;
    case "split":
      return state.canSplit ? null : `Split team tidak diizinkan. ${state.reason}`;
    case "reset":
      return state.canReset ? null : `Reset team tidak diizinkan. ${state.reason}`;
    case "edit":
      return state.canEdit ? null : `Edit player tidak diizinkan. ${state.reason}`;
    case "substitute":
      return state.canSubstitute ? null : `Substitute tidak diizinkan. ${state.reason}`;
    default:
      return null;
  }
}

/** Tone classification used by the UI badge. */
export function rosterLockTone(state: RosterLockState): "open" | "neutral" | "warn" | "frozen" {
  switch (state.kind) {
    case "open":
      return "open";
    case "locked":
      return "neutral";
    case "active":
      return "warn";
    case "sealed":
      return "frozen";
  }
}
