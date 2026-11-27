// Synthetic, sanitized data keyed by runtime function name. Harness only.
import { getFunctionName } from "convex/server";

const scenario = new URLSearchParams(location.search).get("state") ?? "verified";
export const fixtures: Record<string, unknown> = {
  "notifications:unreadSummary": { count: 3, capped: false },
  "push:listLatestAnnouncements": [],
  "profiles:getMyProfile": { ingameNickname: "Pak" },
  "landingAssets:listUpcomingEventPublic": [
    { id: "e1", title: "Charity Match", subtitle: "Fun Match Amal bareng Tim Anomali.", desktopImageUrl: "/fixtures/charity-match-v011.png", actionUrl: null, order: 0, updatedAt: 1 },
    { id: "e2", title: "Perang Bintang", subtitle: null, desktopImageUrl: null, actionUrl: "/jadwal", order: 1, updatedAt: 1 },
  ],
  "community:getCommunitySettings": {
    heroImageUrl: null, introText: null, sosmedLinks: [], championPhotoUrl: null, championTeamName: null, championCaption: null,
    championShowcases: [
      { id: "s3", seasonLabel: "Season 3", title: "", subtitle: "Juara turnamen PLP Season 3.", championTeamName: "Kerja Bakti Turtle", imageUrl: "/fixtures/season-3-champion-v011.png", mobileImageUrl: null, ctaLabel: null, ctaHref: null, isActive: true, sortOrder: 0, createdAt: 3, updatedAt: 3, hasImage: true, willAppearOnHomepage: true },
      { id: "s2", seasonLabel: "Season 2", title: "", subtitle: null, championTeamName: "Kredit Immortal", imageUrl: "/fixtures/season-3-champion-v011.png", mobileImageUrl: null, ctaLabel: null, ctaHref: null, isActive: true, sortOrder: 1, createdAt: 2, updatedAt: 2, hasImage: true, willAppearOnHomepage: true },
      { id: "s1", seasonLabel: "Season 1", title: "", subtitle: null, championTeamName: "Push Rank RT", imageUrl: "/fixtures/season-3-champion-v011.png", mobileImageUrl: null, ctaLabel: null, ctaHref: null, isActive: true, sortOrder: 2, createdAt: 1, updatedAt: 1, hasImage: true, willAppearOnHomepage: true },
    ],
  },
  "playerHistory:getPlayerHistoryPage": {
    items: [{ key: "m", type: "match", timestamp: 1, data: { _id: "m", tournamentId: "t", roomCode: "R", matchId: "x", teamName: "A", opponentTeamName: "B", roundLabel: "Round 2", result: "loss", scoreFor: 0, scoreAgainst: 1 } }],
    nextCursor: null,
    hasMore: false,
  },
};
if (scenario === "empty") {
  fixtures["landingAssets:listUpcomingEventPublic"] = [];
  fixtures["playerHistory:getPlayerHistoryPage"] = { items: [], nextCursor: null, hasMore: false };
}

export function useQuery(ref: unknown, args?: unknown) {
  if (scenario === "loading" || args === "skip") return undefined;
  return fixtures[getFunctionName(ref as never)];
}
export const useMutation = () => async () => null;
export const useAction = () => async () => null;
export const useConvex = () => ({});
export const ConvexProvider = ({ children }: { children: unknown }) => children;
