// Display helpers for the admin announcement "Lihat yg gagal" panel.
//
// Pure — no React, no I/O. Keeps the route component skimmable and
// makes the identity/reason/empty-state rules unit-testable (see
// announcement-delivery-display.test.ts).

export type DeliveryLike = {
  status?: "delivered" | "failed" | "skipped";
  memberName?: string | null;
  errorMessage?: string | null;
  errorCode?: string | null;
};

/** Identity priority: memberName → "Unknown member/device". Never fabricate. */
export function getDeliveryDisplayName(d: DeliveryLike): string {
  const name = d.memberName?.trim();
  return name && name.length > 0 ? name : "Unknown member/device";
}

/**
 * Human reason. errorMessage is already Indonesian (from mapWebPushError
 * server-side), so use it verbatim. Fall back by status.
 */
export function getDeliveryReason(d: DeliveryLike): string {
  const msg = d.errorMessage?.trim();
  if (msg && msg.length > 0) return msg;
  if (d.status === "delivered") return "Terkirim";
  if (d.status === "skipped") {
    return "Dilewati — member belum mengaktifkan notifikasi.";
  }
  return "Gagal dikirim karena error tidak dikenal.";
}

export type DeliveryDetailState =
  | { kind: "loading" }
  | { kind: "has-rows" }
  | { kind: "legacy"; message: string }
  | { kind: "none"; message: string };

/**
 * Decide what the expanded detail panel should show.
 *
 * The important distinction: an OLD announcement sent before
 * per-device logging existed will have failureCount > 0 but zero
 * delivery rows. That's "legacy", not a bug — say so explicitly
 * instead of a confusing "no detail" message.
 */
export function resolveDeliveryDetailState(input: {
  deliveriesLoaded: boolean;
  rowCount: number;
  failureCount: number;
}): DeliveryDetailState {
  if (!input.deliveriesLoaded) return { kind: "loading" };
  if (input.rowCount > 0) return { kind: "has-rows" };
  if (input.failureCount > 0) {
    return {
      kind: "legacy",
      message:
        "Detail per-device belum tersedia untuk announcement lama (dikirim sebelum fitur log pengiriman aktif).",
    };
  }
  return { kind: "none", message: "Tidak ada member yang gagal." };
}
