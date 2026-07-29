// Pure mapper — translates a web-push send failure into:
//   - errorCode    : categorical, machine-friendly (audit log + future
//                    retry policy)
//   - reason       : short Indonesian sentence the admin can read
//   - shouldRemove : true when the subscription is permanently dead
//                    (caller deletes/marks-inactive in DB)
//
// State machine documented in `push-error-reason.test.ts`. Pure — no
// Date, no PII, no I/O — so the audit log entries it produces are
// deterministic across reruns.

export type PushErrorCode =
  | "subscription_expired"
  | "push_service_rejected"
  | "invalid_subscription"
  | "push_service_unavailable"
  | "rate_limited"
  | "network_error"
  | "unknown_error";

export type PushDeliveryFailure = {
  errorCode: PushErrorCode;
  reason: string;
  shouldRemove: boolean;
};

const REASON: Record<PushErrorCode, string> = {
  subscription_expired:
    "Subscription expired — member perlu aktifkan notifikasi ulang.",
  push_service_rejected:
    "Push service menolak request (kemungkinan VAPID config salah).",
  invalid_subscription:
    "Subscription tidak valid — endpoint atau key rusak.",
  push_service_unavailable:
    "Push service lagi gangguan — bisa coba kirim ulang nanti.",
  rate_limited:
    "Push service kena rate limit — kirim ulang sebentar lagi.",
  network_error: "Network error saat kirim — cek koneksi backend.",
  unknown_error: "Gagal kirim — alasan tidak diketahui.",
};

const REMOVABLE: ReadonlySet<PushErrorCode> = new Set([
  "subscription_expired",
  "invalid_subscription",
]);

/**
 * Pure mapper. `statusCode = 0 | undefined` is treated as a network
 * error (web-push throws before getting a response). Message text is
 * inspected only for the explicit `InvalidArgumentError` marker on
 * 400 responses, which web-push emits for malformed VAPID/keys.
 */
export function mapWebPushError(
  statusCode: number | undefined,
  message: string,
): PushDeliveryFailure {
  const code = resolveErrorCode(statusCode, message);
  return {
    errorCode: code,
    reason: REASON[code],
    shouldRemove: REMOVABLE.has(code),
  };
}

export function planPushRetry(
  errorCode: PushErrorCode,
  attemptCount: number,
  retryAfterMs?: number,
): { retry: true; delayMs: number } | { retry: false } {
  if (
    attemptCount >= 3 ||
    (errorCode !== "rate_limited" &&
      errorCode !== "push_service_unavailable" &&
      errorCode !== "network_error")
  ) {
    return { retry: false };
  }
  const exponentialMs = 5_000 * 2 ** Math.max(0, attemptCount - 1);
  return {
    retry: true,
    delayMs: Math.min(60_000, Math.max(exponentialMs, retryAfterMs ?? 0)),
  };
}

function resolveErrorCode(
  statusCode: number | undefined,
  message: string,
): PushErrorCode {
  if (!statusCode || statusCode === 0) return "network_error";
  if (statusCode === 404 || statusCode === 410) {
    return "subscription_expired";
  }
  if (statusCode === 401 || statusCode === 403) {
    return "push_service_rejected";
  }
  if (statusCode === 429) return "rate_limited";
  if (statusCode >= 500 && statusCode < 600) {
    return "push_service_unavailable";
  }
  if (statusCode === 400 && /InvalidArgument/i.test(message)) {
    return "invalid_subscription";
  }
  return "unknown_error";
}
