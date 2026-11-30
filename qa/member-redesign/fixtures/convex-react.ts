// Synthetic, sanitized data keyed by runtime function name. Harness only.
import { getFunctionName } from "convex/server";

const scenario = new URLSearchParams(location.search).get("state") ?? "verified";
export const fixtures: Record<string, unknown> = {
  "notifications:unreadSummary": { count: 3, capped: false },
  "push:listLatestAnnouncements": [],
  "profiles:getMyProfile": {
    _id: "p1",
    clerkUserId: "user_fixture",
    displayName: "Nama panggilan",
    whatsappName: "081200000000",
    currentRankStars: 28,
    reasonToJoin: "Alasan bergabung disamarkan",
    cultureConsent: true,
    ingameNickname: "nickname mlbb",
    ingameNicknameDisplay: "Nickname MLBB",
    mobileLegendId: "12345678",
    mlbbId: "12345678",
    mlbbServerId: "2001",
    mainRole: "Mid",
    secondaryRole: "EXP",
    currentRank: "Mythical Honor",
    usualPlayTime: "21.00",
    province: "Jawa Barat",
    cityOrRegency: "Bandung",
    discordUsername: "pak.discord",
    memberStatus: "verified_member",
    participationStatus: "active",
    allowNotifications: true,
    calendarConnected: false,
    registrationMode: "solo",
    createdAt: Date.UTC(2026, 6, 1),
    updatedAt: 1,
  },
  "profiles:getMyPendingProfileUpdate": null,
  "player_badges:getMyBadges": [],
  "memberLink:getMyMemberLinkStatus": { state: "manual_profile" },
  "tournamentParticipation:listMyActiveTournamentParticipations": [
    {
      tournamentId: "t1",
      tournamentName: "testroom",
      tournamentStatus: "registration_open",
      roomCode: "R1",
      roomTitle: "testroom",
      participantMode: "individual",
      participationMode: "solo",
      registrationStatus: "open",
      registrationDeadline: null,
      status: "joined",
      teamAssignmentState: "not_applicable",
      team: null,
    },
  ],
  "landingAssets:listUpcomingEventPublic": [
    {
      id: "e1",
      title: "Charity Match",
      subtitle: "Fun Match Amal bareng Tim Anomali.",
      desktopImageUrl: "/fixtures/charity-match-v011.png",
      actionUrl: null,
      order: 0,
      updatedAt: 1,
    },
    {
      id: "e2",
      title: "Perang Bintang",
      subtitle: null,
      desktopImageUrl: null,
      actionUrl: "/jadwal",
      order: 1,
      updatedAt: 1,
    },
  ],
  "community:getCommunitySettings": {
    heroImageUrl: null,
    introText: null,
    adminWhatsappNumber: "6281200000000",
    sosmedLinks: [],
    championPhotoUrl: null,
    championTeamName: null,
    championCaption: null,
    championShowcases: [
      {
        id: "s3",
        seasonLabel: "Season 3",
        title: "",
        subtitle: "Juara turnamen PLP Season 3.",
        championTeamName: "Kerja Bakti Turtle",
        imageUrl: "/fixtures/season-3-champion-v011.png",
        mobileImageUrl: null,
        ctaLabel: null,
        ctaHref: null,
        isActive: true,
        sortOrder: 0,
        createdAt: 3,
        updatedAt: 3,
        hasImage: true,
        willAppearOnHomepage: true,
      },
      {
        id: "s2",
        seasonLabel: "Season 2",
        title: "",
        subtitle: null,
        championTeamName: "Kredit Immortal",
        imageUrl: "/fixtures/season-3-champion-v011.png",
        mobileImageUrl: null,
        ctaLabel: null,
        ctaHref: null,
        isActive: true,
        sortOrder: 1,
        createdAt: 2,
        updatedAt: 2,
        hasImage: true,
        willAppearOnHomepage: true,
      },
      {
        id: "s1",
        seasonLabel: "Season 1",
        title: "",
        subtitle: null,
        championTeamName: "Push Rank RT",
        imageUrl: "/fixtures/season-3-champion-v011.png",
        mobileImageUrl: null,
        ctaLabel: null,
        ctaHref: null,
        isActive: true,
        sortOrder: 2,
        createdAt: 1,
        updatedAt: 1,
        hasImage: true,
        willAppearOnHomepage: true,
      },
    ],
  },
  "playerHistory:getPlayerHistoryPage": {
    items: [
      {
        key: "m",
        type: "match",
        timestamp: 1,
        data: {
          _id: "m",
          tournamentId: "t",
          roomCode: "R",
          matchId: "x",
          teamName: "A",
          opponentTeamName: "B",
          roundLabel: "Round 2",
          result: "loss",
          scoreFor: 0,
          scoreAgainst: 1,
        },
      },
    ],
    nextCursor: null,
    hasMore: false,
  },
};
// Per-area fixtures (fixtures/areas/<area>.ts): `default` adds functions, `applyScenario` adjusts them.
type Area = {
  default?: Record<string, unknown>;
  applyScenario?: (f: Record<string, unknown>, scenario: string) => void;
};
const areas = Object.values(import.meta.glob<Area>("./areas/*.ts", { eager: true }));
for (const area of areas) Object.assign(fixtures, area.default);
for (const area of areas) area.applyScenario?.(fixtures, scenario);
if (scenario === "empty") {
  fixtures["landingAssets:listUpcomingEventPublic"] = [];
  fixtures["playerHistory:getPlayerHistoryPage"] = { items: [], nextCursor: null, hasMore: false };
}

export function useQuery(ref: unknown, args?: unknown) {
  if (scenario === "loading" || args === "skip") return undefined;
  // ?state=error → every query throws (route error boundaries); ?errorFn=a:b → only that function.
  const name = getFunctionName(ref as never);
  const errorFn = new URLSearchParams(location.search).get("errorFn");
  // Shell queries stay up under ?state=error so page-level fallbacks render inside the shell.
  const shellQuery = name === "notifications:unreadSummary" || name === "push:listLatestAnnouncements";
  if ((scenario === "error" && !shellQuery) || errorFn === name) throw new Error(`fixture query failed: ${name}`);
  return fixtures[getFunctionName(ref as never)];
}
// ?fail=1 makes every mutation reject, to render save-failure states.
export const useMutation = () => async () => {
  await new Promise((r) => setTimeout(r, 300));
  if (new URLSearchParams(location.search).has("fail"))
    throw new Error("Koneksi ke server terputus.");
  return {};
};
export const useAction = () => async () => null;
export const useConvex = () => ({});
export const ConvexProvider = ({ children }: { children: unknown }) => children;
export const useConvexAuth = () => ({ isLoading: scenario === "loading", isAuthenticated: true });
export const useConvexConnectionState = () => ({ isWebSocketConnected: true, hasInflightRequests: false });
export const useConvexQuery = useQuery;
// Object-form query hook (member verification); same fixture lookup, status-wrapped.
export function useQuery_experimental({ query, args }: { query: unknown; args: unknown }) {
  if (scenario === "loading" || args === "skip") return { status: "pending", data: undefined };
  const name = getFunctionName(query as never);
  if (scenario === "error") return { status: "error", error: new Error(`fixture query failed: ${name}`) };
  return { status: "success", data: fixtures[name] };
}
export function usePaginatedQuery(ref: unknown, args: unknown) {
  const page = useQuery(ref, args) as { items?: unknown[]; page?: unknown[] } | unknown[] | undefined;
  const results = Array.isArray(page) ? page : (page?.page ?? page?.items ?? []);
  return { results, status: page === undefined ? "LoadingFirstPage" : "Exhausted", isLoading: page === undefined, loadMore: () => {} };
}
// Modules like src/lib/convex.ts construct a client at import; harness never connects.
export class ConvexReactClient {
  constructor(..._args: unknown[]) {}
  setAuth() {}
  clearAuth() {}
  close() {}
}
