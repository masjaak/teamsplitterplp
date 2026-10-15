import { getFunctionName } from "convex/server";
import {
  fixtureDataForState,
  fixtureList,
  fixtureMemberProfile,
  generationPreview,
} from "./fixture-data";

export class ConvexReactClient {
  constructor(_url: string) {}
}

export function useQuery(reference: unknown, args?: unknown) {
  if (args === "skip") return undefined;
  const name = getFunctionName(reference as never);
  const fixtureData = fixtureDataForState(
    typeof window === "undefined"
      ? "ongoing"
      : (new URLSearchParams(window.location.search).get("state") ?? "ongoing"),
  );
  if (name === "profiles:getMyProfile") return fixtureMemberProfile;
  if (name === "settings:getSettings") return { portalStatus: "open" };
  if (name === "tournaments:list") return fixtureList;
  if (name === "tournaments:getAdmin") return fixtureData;
  if (name === "tournaments:getPublishedBracket")
    return { matches: fixtureData.matches, participants: fixtureData.participants };
  if (name === "tournaments:healthCheck") return { status: "ready", issues: [] };
  if (name === "auth:getCurrentAdminAccess")
    return {
      role: "superadmin",
      status: "active",
      permissions: [
        "tournament_management",
        "bracket_match",
        "dashboard",
        "landing_assets",
        "review_approval",
      ],
    };
  if (name === "auth:getCurrentAdmin")
    return { _id: "fixture-admin", username: "fixture", label: "PLP QA Fixture" };
  if (name === "tournaments:previewTeamGeneration") return generationPreview;
  if (name.includes("preview")) return undefined;
  return undefined;
}

export function useAction(reference: unknown) {
  const name = getFunctionName(reference as never);
  return async (...args: unknown[]) => ({ name, args });
}

export function usePaginatedQuery() {
  return { results: [], status: "Exhausted", loadMore: () => undefined };
}

export function useQuery_experimental({ query, args }: { query: unknown; args: unknown }) {
  if (args === "skip") return { status: "success", data: null };
  const name = getFunctionName(query as never);
  if (name === "profiles:getMemberVerificationCounts") {
    return {
      status: "success",
      data: { total: 0, pending: 0, needsReview: 0, verified: 0, needsUpdate: 0 },
    };
  }
  if (name === "profiles:listMemberVerificationProfiles") {
    return { status: "success", data: { rows: [], total: 0, hasMore: false } };
  }
  return { status: "success", data: null };
}

export function useConvexConnectionState() {
  return { connectionCount: 1, hasEverConnected: true, isWebSocketConnected: true };
}

export function useMutation(reference: unknown) {
  const name = getFunctionName(reference as never);
  return async (...args: unknown[]) => ({ name, args });
}

export function useConvex() {
  return { query: async () => undefined, mutation: async () => undefined };
}

export function useConvexAuth() {
  return { isLoading: false, isAuthenticated: true };
}
