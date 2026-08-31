export type PublicRevealState = "waiting" | "visible";
export type PublicRevealEvent = "intersect" | "reduced" | "unsupported";

export function transitionPublicReveal(
  state: PublicRevealState,
  event: PublicRevealEvent,
): PublicRevealState {
  if (state === "visible") return state;
  return event === "intersect" || event === "reduced" || event === "unsupported"
    ? "visible"
    : state;
}
