// Pure rate-limiter for the /admin username/password gate.
//
// Convex actions don't expose request IPs, so this is a GLOBAL rolling
// limiter — one shared bucket. Generous thresholds keep legit admins
// unblocked; the goal is to prevent a brute-force script from cycling
// through password guesses faster than once every ~30s on average.
//
// State machine: a list of `{ success, attemptedAt }` rows persisted
// in the compatibility table `pinAttempts`. `loginAdmin` queries recent rows, calls this helper,
// and either rejects with a "Coba lagi nanti" ConvexError or proceeds with
// the password hash comparison.
//
// Transitions:
//   inWindow_fails < MAX  → allow         (admin can attempt password)
//   inWindow_fails ≥ MAX  → block         (return retryAfterMs)
//   nowMs ≥ oldest + WIN  → entry leaves  (the oldest fail aging out
//                                            is what computes retryAfterMs)

export const PIN_RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
export const PIN_RATE_LIMIT_MAX_FAILS = 10;

export type PinAttemptRow = {
  success: boolean;
  attemptedAt: number;
};

export type RateLimitDecision =
  | { allowed: true }
  | { allowed: false; retryAfterMs: number };

export function evaluatePinAttemptRateLimit(
  attempts: ReadonlyArray<PinAttemptRow>,
  nowMs: number,
): RateLimitDecision {
  const windowStart = nowMs - PIN_RATE_LIMIT_WINDOW_MS;
  const inWindowFails = attempts.filter(
    (a) => a.success === false && a.attemptedAt > windowStart,
  );
  if (inWindowFails.length < PIN_RATE_LIMIT_MAX_FAILS) {
    return { allowed: true };
  }
  // Oldest in-window fail determines when the bucket frees one slot.
  const oldest = inWindowFails.reduce(
    (acc, cur) => (cur.attemptedAt < acc ? cur.attemptedAt : acc),
    inWindowFails[0].attemptedAt,
  );
  const retryAfterMs = oldest + PIN_RATE_LIMIT_WINDOW_MS - nowMs;
  return {
    allowed: false,
    retryAfterMs: Math.max(retryAfterMs, 0),
  };
}
