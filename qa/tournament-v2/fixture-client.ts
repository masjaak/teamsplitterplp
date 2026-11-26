import { getFunctionName } from "convex/server";
import {
  fixtureDataForState,
  fixtureList,
  fixtureMemberProfile,
  generationPreview,
} from "./fixture-data";
const at = () => new Date("2027-01-05T12:00:00Z").getTime();
const capabilities = {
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
type FixtureArgs = Record<string, unknown> | "skip";
export const getConvexUrl = () => "fixture://isolated";
export const MISSING_CONVEX_URL_MESSAGE = "Missing Convex environment variable: VITE_CONVEX_URL";
export function getConvexClient() {
  return client;
}
export const getRuntimeClient = getConvexClient;
export function getConvexHttpClient() {
  return client;
}
const client = {
  query: async (reference: unknown, args: FixtureArgs) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(reference as never);
    if (name === "profiles:getMyProfile") return fixtureMemberProfile;
    const fixtureData = fixtureDataForState(
      typeof window === "undefined"
        ? "ongoing"
        : (new URLSearchParams(window.location.search).get("state") ?? "ongoing"),
    );
    if (name === "settings:getSettings") return { portalStatus: "open" };
    if (name === "tournaments:list") return fixtureList;
    if (name === "tournaments:getAdmin") return fixtureData;
    if (name === "tournaments:getPublishedBracket")
      return { matches: fixtureData.matches, participants: fixtureData.participants };
    if (name === "tournaments:healthCheck") return { status: "ready", issues: [] };
    if (name === "tournaments:getPublic") return null;
    if (name === "tournaments:previewSchedule")
      return {
        expectedRevision: fixtureData.tournament.revision,
        stageName: fixtureData.stages[0].name,
        fingerprint: "fixture-schedule",
        config: {
          startDate: "2027-01-10",
          timezone: "WIB",
          dailyStart: "20:00",
          dailyEnd: "00:00",
          slotIntervalMinutes: 60,
          bo1Minutes: 60,
          bo3Minutes: 120,
          bo5Minutes: 180,
          parallelCapacity: 1,
          restBufferMinutes: 30,
        },
        rows: fixtureData.matches.slice(0, 4).map((m, index) => ({
          matchId: m._id,
          matchKey: m.matchKey,
          scheduledAt: at() + index * 3600000,
          previousScheduledAt: m.scheduledAt,
          scheduleRevision: m.scheduleRevision ?? 1,
          source: "auto",
          conditional: false,
        })),
        conflicts: [],
        warnings: ["Reset final dijadwalkan hanya jika diperlukan."],
        changeCount: 4,
      };
    if (name === "tournaments:previewMatchSchedule")
      return {
        scheduleRevision: 1,
        scheduledAt: at() + 3600000,
        conflicts: [],
        warnings: [],
        requiresPastConfirmation: false,
      };
    if (name === "tournaments:previewTeamGeneration") return generationPreview;
    if (name === "tournaments:previewMatchCorrection")
      return {
        canApply: true,
        expectedRevision: 1,
        fingerprint: "fixture-correction",
        resetImpact: "activate",
        tournamentStatusAfter: "ongoing",
        resetMatchId: "de-gf-reset",
        scheduledAt: at() + 7200000,
        scheduleSource: "manual",
        warning: "Preview fixture only.",
      };
    if (name === "tournaments:previewStage")
      return {
        matches: fixtureData.matches,
        participants: fixtureData.participants,
        valid: true,
        revision: 1,
        previewToken: "fixture-preview",
      };
    if (name === "tournaments:previewAdvancement")
      return { standings: [], qualifierIds: [], expectedRevision: 1 };
    if (name === "auth:getCurrentAdminAccess") return capabilities;
    if (name === "auth:getCurrentAdmin")
      return { _id: "fixture-admin", username: "fixture", label: "PLP QA Fixture" };
    if (name === "publicReviews:pendingCount" || name === "notifications:adminUnreadSummary")
      return name.includes("Unread") ? { count: 0 } : 0;
    if (name === "landingAssets:health") return { emptyRequiredSlots: 0, emptySlots: 0 };
    if (name === "adminSearch:search") return [];
    return undefined;
  },
  mutation: async (reference: unknown, args: Record<string, unknown>) => {
    const name = getFunctionName(reference as never);
    if (name === "tournaments:createEvent")
      return {
        tournamentId: "fixture-cup",
        roomId: "fixture-room",
        roomCode: "plp-fixture-cup",
        quotaPlayers:
          (typeof args.capacity === "number" ? args.capacity : 0) *
          (args.competitionType === "5v5" ? 5 : 1),
        idempotent: false,
      };
    if (name === "tournaments:generateTeams")
      return { teamCount: 4, assignedPlayerCount: 20, revision: 2 };
    if (name === "tournaments:lockRoster") return { rosterStatus: "locked", revision: 2 };
    if (name === "tournaments:applySchedule") return { updatedCount: 4, idempotent: false };
    if (name === "tournaments:updateMatchResult") return { completed: false, idempotent: false };
    if (name === "tournaments:correctMatchResult") return { completed: false, idempotent: false };
    if (name === "tournaments:setTournamentMatchSchedule")
      return { updated: true, scheduleRevision: 2 };
    if (name === "tournaments:applyStage") return { applied: true };
    if (name === "tournaments:publishStage") return { status: "published" };
    if (name === "tournaments:startStage") return { status: "active" };
    if (name === "tournaments:transition")
      return { status: args.event === "complete" ? "completed" : "ongoing" };
    if (name === "tournaments:syncParticipants") return { saved: true };
    if (name === "tournaments:promoteWaitlistEntry") return { promoted: true };
    if (name === "tournaments:deletePermanent") return { deleted: true };
    if (name === "adminNotifications:markRead") return { updated: true };
    return { updated: true };
  },
  action: async () => ({
    token: "isolated-fixture-session-token",
    expiresAt: Date.parse("2030-01-01T00:00:00Z"),
    label: "PLP QA Fixture",
  }),
};
