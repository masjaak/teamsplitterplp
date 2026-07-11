export type RootHydrationPhase = "neutral" | "public" | "auth-ready";

export function getRootHydrationPhase({
  clientMounted,
  clerkLoaded,
  canRenderWithoutAuth,
}: {
  clientMounted: boolean;
  clerkLoaded: boolean;
  canRenderWithoutAuth: boolean;
}): RootHydrationPhase {
  if (canRenderWithoutAuth) return "public";
  if (!clientMounted || !clerkLoaded) return "neutral";
  return "auth-ready";
}
