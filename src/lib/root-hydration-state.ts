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
  if (!clientMounted) return "neutral";
  if (canRenderWithoutAuth) return "public";
  if (!clerkLoaded) return "neutral";
  return "auth-ready";
}
