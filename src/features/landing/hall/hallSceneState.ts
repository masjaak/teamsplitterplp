export type HallSceneState = "poster" | "loading" | "ready" | "fallback" | "reduced" | "disposed";
export type HallSceneEvent =
  | "load"
  | "ready"
  | "fail"
  | "context-lost"
  | "context-restored"
  | "reduce"
  | "restore"
  | "restore-ready"
  | "dispose";

const transitions: Record<HallSceneState, Partial<Record<HallSceneEvent, HallSceneState>>> = {
  poster: { load: "loading", reduce: "reduced", dispose: "disposed" },
  loading: { ready: "ready", fail: "fallback", reduce: "reduced", dispose: "disposed" },
  ready: { fail: "fallback", "context-lost": "fallback", reduce: "reduced", dispose: "disposed" },
  fallback: {
    load: "loading",
    "context-restored": "loading",
    reduce: "reduced",
    dispose: "disposed",
  },
  reduced: { restore: "poster", "restore-ready": "ready", dispose: "disposed" },
  disposed: {},
};

export function transitionHallScene(
  state: HallSceneState,
  event: HallSceneEvent,
): HallSceneState | null {
  return transitions[state][event] ?? null;
}

export function shouldStartHallScene(state: HallSceneState, prefersReducedMotion: boolean) {
  return state === "poster" && !prefersReducedMotion;
}

export function usesStaticHallPresentation(state: HallSceneState, prefersReducedMotion: boolean) {
  return prefersReducedMotion || state === "fallback" || state === "reduced";
}
