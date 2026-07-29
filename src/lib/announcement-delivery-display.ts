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

export type AnnouncementDeliveryRow = DeliveryLike & {
  _id: string;
  profileKey: string;
  deviceLabel: string | null;
  resultCategory: string;
  errorCode: string | null;
  errorMessage: string | null;
  retryCount: number;
  createdAt: number;
};

export function groupAnnouncementDeliveries(rows: AnnouncementDeliveryRow[]) {
  const groups = new Map<
    string,
    {
      profileKey: string;
      memberName: string | null;
      status: string;
      activeDeviceCount: number;
      acceptedCount: number;
      failedCount: number;
      devices: AnnouncementDeliveryRow[];
    }
  >();
  for (const row of rows) {
    const group = groups.get(row.profileKey) ?? {
      profileKey: row.profileKey,
      memberName: row.memberName ?? null,
      status: "skipped",
      activeDeviceCount: 0,
      acceptedCount: 0,
      failedCount: 0,
      devices: [],
    };
    group.devices.push(row);
    if (row.resultCategory !== "no_subscription") group.activeDeviceCount += 1;
    if (row.status === "delivered") group.acceptedCount += 1;
    if (row.status === "failed") group.failedCount += 1;
    groups.set(row.profileKey, group);
  }
  for (const group of groups.values()) {
    const categories = group.devices.map((row) => row.resultCategory);
    group.status = categories.every((category) => category === "no_subscription")
      ? "no_subscription"
      : group.acceptedCount > 0 && group.failedCount > 0
        ? "partial_success"
        : group.acceptedCount === group.activeDeviceCount && group.activeDeviceCount > 0
          ? "accepted"
          : categories.every((category) => category === "invalid_endpoint")
            ? "all_invalid"
            : categories.some((category) => category === "configuration_failure")
              ? "configuration_failure"
              : categories.some(
                    (category) => category === "temporary_failure" || category === "retrying",
                  )
                ? "temporary_failure"
                : "skipped";
  }
  return [...groups.values()];
}

export function getProfileDeliveryStatusLabel(status: string) {
  if (status === "accepted") return "Push accepted";
  if (status === "partial_success") return "Sebagian perangkat berhasil";
  if (status === "no_subscription") return "Tidak ada subscription";
  if (status === "all_invalid") return "Semua endpoint invalid";
  if (status === "configuration_failure") return "Gagal konfigurasi";
  if (status === "temporary_failure") return "Gagal sementara";
  return "Dilewati";
}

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
  | { kind: "recording-error"; message: string }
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
  legacyDeliveryDetails?: boolean;
  expectedDeviceAttempts?: number;
}): DeliveryDetailState {
  if (!input.deliveriesLoaded) return { kind: "loading" };
  if (input.rowCount > 0) return { kind: "has-rows" };
  if (input.legacyDeliveryDetails) {
    return {
      kind: "legacy",
      message: "Detail per-device belum tersedia untuk announcement lama.",
    };
  }
  if (input.failureCount > 0 || (input.expectedDeviceAttempts ?? 0) > 0)
    return {
      kind: "recording-error",
      message: "Data pengiriman belum tersedia karena terjadi kesalahan pencatatan.",
    };
  return { kind: "none", message: "Tidak ada member yang gagal." };
}
