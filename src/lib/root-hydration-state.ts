export type RootHydrationPhase = "neutral" | "public" | "auth-ready";
export type RootBootState =
  | "initial_splash"
  | "clerk_loading"
  | "clerk_slow"
  | "clerk_error"
  | "auth_ready";

export function getRootHydrationPhase({
  clientMounted,
  clerkLoaded,
  canRenderWithoutAuth,
  renderPublicImmediately = false,
}: {
  clientMounted: boolean;
  clerkLoaded: boolean;
  canRenderWithoutAuth: boolean;
  renderPublicImmediately?: boolean;
}): RootHydrationPhase {
  if (renderPublicImmediately && canRenderWithoutAuth) return "public";
  if (!clientMounted) return "neutral";
  if (canRenderWithoutAuth) return "public";
  if (!clerkLoaded) return "neutral";
  return "auth-ready";
}

export function getRootBootState({
  clientMounted,
  clerkLoaded,
  clerkFailed,
  bootHoldElapsed,
  slowElapsed,
  terminalElapsed,
}: {
  clientMounted: boolean;
  clerkLoaded: boolean;
  clerkFailed: boolean;
  bootHoldElapsed: boolean;
  slowElapsed: boolean;
  terminalElapsed: boolean;
}): RootBootState {
  if (clerkFailed) return "clerk_error";
  if (!clientMounted) return "initial_splash";
  // The hold only picks splash vs loading copy while Clerk is still loading (MEMBER-PERF-001).
  if (clerkLoaded) return "auth_ready";
  if (!bootHoldElapsed) return "initial_splash";
  if (terminalElapsed) return "clerk_error";
  if (slowElapsed) return "clerk_slow";
  return "clerk_loading";
}

/**
 * Vercel serves the prerendered /spa-shell document for every non-root URL (vercel.json).
 * Its first client render must match that markup, so it uses the masked path until mounted.
 */
export function getRootRenderPath(input: {
  pathname: string;
  clientMounted: boolean;
  shellDocument: boolean;
}): string {
  return input.shellDocument && !input.clientMounted ? "/spa-shell" : input.pathname;
}

/** Only the prerendered /spa-shell document carries this head marker (postbuild strips preloads). */
export function isSpaShellDocument(): boolean {
  return typeof document !== "undefined" && !!document.querySelector('meta[name="plp-spa-shell"]');
}
