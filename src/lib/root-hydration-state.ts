export type RootHydrationPhase = "neutral" | "public" | "auth-ready";

export function getRootHydrationPhase({
  clientMounted,
  clerkLoaded,
  canRenderWithoutAuth,
  canRenderBeforeMount,
}: {
  clientMounted: boolean;
  clerkLoaded: boolean;
  canRenderWithoutAuth: boolean;
  canRenderBeforeMount: boolean;
}): RootHydrationPhase {
  if (canRenderWithoutAuth && (clientMounted || canRenderBeforeMount)) return "public";
  if (!clientMounted || !clerkLoaded) return "neutral";
  return "auth-ready";
}
