import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));

type MemberOwnedFunction = {
  file: string;
  name: string;
  kind: "query" | "mutation" | "action";
};

const MEMBER_OWNED_FUNCTIONS: MemberOwnedFunction[] = [
  { file: "profiles.ts", name: "getMyProfile", kind: "query" },
  { file: "push.ts", name: "getMySubscriptions", kind: "query" },
  { file: "push.ts", name: "getMyPushStatus", kind: "query" },
  { file: "pushActions.ts", name: "sendPushToSelf", kind: "action" },
  { file: "memberLink.ts", name: "getMyMemberLinkStatus", kind: "query" },
  { file: "attendance.ts", name: "getMyAttendance", kind: "query" },
  { file: "tournamentResponses.ts", name: "getMyResponse", kind: "query" },
  { file: "tournamentParticipation.ts", name: "getMyTournamentParticipation", kind: "query" },
  { file: "tournamentParticipation.ts", name: "listMemberPickerOptions", kind: "query" },
  { file: "player_badges.ts", name: "getMyBadges", kind: "query" },
  { file: "playerHistory.ts", name: "getPlayerHistory", kind: "query" },
  { file: "signedUsers.ts", name: "upsertCurrentUserSeen", kind: "mutation" },
  { file: "profiles.ts", name: "createProfile", kind: "mutation" },
  { file: "profiles.ts", name: "updateProfile", kind: "mutation" },
  { file: "push.ts", name: "subscribePush", kind: "mutation" },
  { file: "push.ts", name: "unsubscribePush", kind: "mutation" },
  { file: "push.ts", name: "deactivatePushSubscriptionByEndpoint", kind: "mutation" },
  { file: "memberLink.ts", name: "linkMyMemberRow", kind: "mutation" },
  { file: "memberLink.ts", name: "requestMemberClaim", kind: "mutation" },
  { file: "attendance.ts", name: "selfCheckIn", kind: "mutation" },
  { file: "tournamentResponses.ts", name: "setMyResponse", kind: "mutation" },
  { file: "tournamentResponses.ts", name: "clearMyResponse", kind: "mutation" },
  { file: "tournamentParticipation.ts", name: "joinTournamentSolo", kind: "mutation" },
  { file: "tournamentParticipation.ts", name: "joinTournamentWithParty", kind: "mutation" },
  { file: "tournamentParticipation.ts", name: "leaveTournament", kind: "mutation" },
  { file: "playerHistory.ts", name: "logCalendarEngagement", kind: "mutation" },
];

const VERIFIED_MEMBER_FUNCTIONS: MemberOwnedFunction[] = [
  { file: "attendance.ts", name: "getMyAttendance", kind: "query" },
  { file: "attendance.ts", name: "selfCheckIn", kind: "mutation" },
  { file: "tournamentResponses.ts", name: "getMyResponse", kind: "query" },
  { file: "tournamentResponses.ts", name: "setMyResponse", kind: "mutation" },
  { file: "tournamentResponses.ts", name: "clearMyResponse", kind: "mutation" },
  { file: "playerHistory.ts", name: "getPlayerHistory", kind: "query" },
  { file: "playerHistory.ts", name: "getPlayerHistoryPage", kind: "query" },
];

function readConvexFile(file: string) {
  return readFileSync(resolve(HERE, file), "utf-8");
}

function extractExportedFunction(src: string, target: MemberOwnedFunction): string {
  const lines = src.split("\n");
  const start = lines.findIndex((line) =>
    new RegExp(`^export\\s+const\\s+${target.name}\\s*=\\s*${target.kind}\\s*\\(`).test(line),
  );
  if (start < 0) throw new Error(`Missing ${target.file}:${target.name}`);

  let depth = 0;
  const body: string[] = [];
  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    body.push(line);
    for (const ch of line) {
      if (ch === "{") depth++;
      if (ch === "}") depth--;
    }
    if (depth === 0 && i > start && /^}\s*\)\s*;?\s*$/.test(line)) break;
  }
  return body.join("\n");
}

describe("member-owned Convex functions derive identity server-side", () => {
  it("has a strict current-user auth helper with no client-id fallback", () => {
    const src = readConvexFile("authz.ts");
    const helperStart = src.indexOf("export async function requireCurrentClerkUserId");

    expect(helperStart).toBeGreaterThanOrEqual(0);

    const helperBody = src.slice(helperStart, src.indexOf("\n}", helperStart) + 2);

    // State machine guard:
    // signed_out -> Unauthorized
    // authenticated -> identity.subject
    // spoofed_args -> identity.subject, caller-supplied clerkUserId ignored
    expect(helperBody).toContain("getUserIdentity");
    expect(helperBody).toContain("identity?.subject");
    expect(helperBody).toContain("Unauthorized");
    expect(helperBody).not.toContain("clientClerkUserId");
    expect(helperBody).not.toContain("LEGACY_UNVERIFIED_CLIENT_CLERK_ID");
    expect(helperBody).not.toContain("resolveIdentityDecision");
  });

  it.each(MEMBER_OWNED_FUNCTIONS)("$file:$name requires server-derived identity", (target) => {
    const body = extractExportedFunction(readConvexFile(target.file), target);
    const guard =
      VERIFIED_MEMBER_FUNCTIONS.some(
        (verified) => verified.file === target.file && verified.name === target.name,
      )
        ? target.file === "playerHistory.ts"
          ? "requireVerifiedMember(ctx, { allowMissing: true })"
          : "requireVerifiedMember(ctx)"
        : target.file === "tournamentParticipation.ts"
        ? "requireRoomEligibleMemberProfile(ctx)"
        : "requireCurrentClerkUserId(ctx)";

    expect(body).toContain(guard);
  });

  it.each(VERIFIED_MEMBER_FUNCTIONS)("$file:$name requires a verified member", (target) => {
    expect(extractExportedFunction(readConvexFile(target.file), target)).toContain(
      target.file === "playerHistory.ts"
        ? "requireVerifiedMember(ctx, { allowMissing: true })"
        : "requireVerifiedMember(ctx)",
    );
  });
});
