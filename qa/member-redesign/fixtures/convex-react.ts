// Synthetic, sanitized data keyed by runtime function name. Harness only.
import { getFunctionName } from "convex/server";

const scenario = new URLSearchParams(location.search).get("state") ?? "verified";
export const fixtures: Record<string, unknown> = {
  "notifications:unreadSummary": { count: 3, capped: false },
  "push:listLatestAnnouncements": [],
};

export function useQuery(ref: unknown) {
  if (scenario === "loading") return undefined;
  return fixtures[getFunctionName(ref as never)];
}
export const useMutation = () => async () => null;
export const useAction = () => async () => null;
export const useConvex = () => ({});
export const ConvexProvider = ({ children }: { children: unknown }) => children;
