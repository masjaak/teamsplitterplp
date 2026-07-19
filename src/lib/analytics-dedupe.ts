type SessionStorageLike = Pick<Storage, "getItem" | "setItem">;

export function getAnalyticsSessionId(storage: SessionStorageLike) {
  const key = "plpAnalyticsSessionId";
  const existing = storage.getItem(key);
  if (existing) return existing;
  const generated =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  storage.setItem(key, generated);
  return generated;
}

function normalizePart(value: string) {
  return value.replace(/\s+/g, " ").trim().slice(0, 120);
}

export function buildAnalyticsEventId({
  eventType,
  path,
  sessionId,
}: {
  eventType: "landing_view" | "app_open" | "sign_in_seen";
  path: string;
  sessionId: string;
}) {
  return [normalizePart(eventType), normalizePart(sessionId), normalizePart(path) || "/"].join(":");
}

/** Claims the event before the network mutation starts, so failed calls and
 * Strict Mode effect replays cannot create retry/render loops. */
export function claimAnalyticsEvent(storage: SessionStorageLike, eventId: string): boolean {
  const key = `plp_analytics:${eventId}`;
  try {
    if (storage.getItem(key) === "1") return false;
    storage.setItem(key, "1");
    return true;
  } catch {
    return false;
  }
}
