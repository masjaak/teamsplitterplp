export type LandingDataAvailability = "loading" | "unavailable" | "ready";

export function landingDataPending(reads: readonly unknown[]) {
  return reads.some((value) => value === undefined);
}

export function landingDataAvailability(pending: boolean, slow: boolean): LandingDataAvailability {
  if (!pending) return "ready";
  return slow ? "unavailable" : "loading";
}
