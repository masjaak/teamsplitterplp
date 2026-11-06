import type { QueryCtx } from "../_generated/server";
import type { ProfileDoc, SignedUserDoc, ProfileUpdateRequestDoc } from "./profileModel";
import { storedMemberStatus, classifyMemberVerificationRow, getExistingUserImpact } from "./profileMembershipPolicy";
import { normalizeVerificationSearchValue, findMemberVerificationSearchMatch } from "./profileVerificationSearch";
import { type MemberVerificationAdminProfile, publicSafeMemberVerificationProfile, publicSafeProfileUpdateRequest, buildMemberVerificationDashboard } from "./profileVerificationProjection";

type MemberVerificationQueryInput = { search?: string; limit?: number; section?: MemberVerificationSection; cursor?: string; pageSize?: number; requestKey?: number };

export async function listMemberVerificationProfilesImpl(ctx: QueryCtx, args: MemberVerificationQueryInput) {
  if (args.section) {
    const section = args.section;
    const pageSize = Math.min(Math.max(args.pageSize ?? 25, 1), MEMBER_VERIFICATION_SCAN_LIMIT);
    const search = normalizeVerificationSearchValue(args.search ?? "");
    const offset = parseMemberVerificationCursor(args.cursor, section, search);
    if (offset === null) return memberVerificationEmptyPage();

    if (section === "updates") {
      const [requests, signedUsers] = await Promise.all([
        ctx.db
          .query("profileUpdateRequests")
          .withIndex("by_status", (q) => q.eq("status", "pending"))
          .order("desc")
          .take(MEMBER_VERIFICATION_SCAN_LIMIT),
        search
          ? ctx.db.query("signedUsers").take(MEMBER_VERIFICATION_SCAN_LIMIT)
          : Promise.resolve([]),
      ]);
      const usernames = signedUsernameByClerkId(signedUsers as SignedUserDoc[]);
      const matches = (
        await Promise.all(
          (requests as ProfileUpdateRequestDoc[]).map(async (request) => {
            const profile = (await ctx.db.get(request.profileId)) as ProfileDoc | null;
            if (!isVisibleProfileUpdate(profile)) return null;
            const match = search
              ? findMemberVerificationSearchMatch(profile, search, {
                  currentUsername: usernames.get(profile.clerkUserId),
                  legacyUsername: profile.plpUsername,
                })
              : null;
            if (search && !match) return null;
            return {
              row: publicSafeProfileUpdateRequest(request, profile),
              score: match?.score ?? 0,
              updatedAt: request.updatedAt,
              id: String(request._id),
            };
          }),
        )
      ).filter((row): row is NonNullable<typeof row> => row !== null);
      matches.sort(
        (left, right) =>
          left.score - right.score ||
          right.updatedAt - left.updatedAt ||
          left.id.localeCompare(right.id),
      );
      const rows = matches.slice(offset, offset + pageSize).map(({ row }) => row);
      const hasMore = offset + rows.length < matches.length;
      return {
        rows,
        nextCursor: hasMore
          ? memberVerificationCursor(section, search, offset + rows.length)
          : null,
        hasMore,
        totalMatched: matches.length,
        scannedCount: requests.length,
        isDone: !hasMore,
        capped: requests.length === MEMBER_VERIFICATION_SCAN_LIMIT,
      };
    }

    const bucketBySection = {
      update: "needs_update",
      pending: "pending_review",
      needs: "needs_review",
      verified: "verified_member",
      rejected: "rejected",
      banned: "banned",
    } as const;
    const expectedBucket = bucketBySection[section];
    // ponytail: bounded O(n) classification keeps counts, rows, and ranking identical;
    // add a persisted bucket/search index only when the 2k ceiling is approached.
    const [scanned, signedUsers] = await Promise.all([
      ctx.db
        .query("profiles")
        .withIndex("by_updatedAt")
        .order("desc")
        .take(MEMBER_VERIFICATION_SCAN_LIMIT),
      search
        ? ctx.db.query("signedUsers").take(MEMBER_VERIFICATION_SCAN_LIMIT)
        : Promise.resolve([]),
    ]);
    const usernames = signedUsernameByClerkId(signedUsers as SignedUserDoc[]);
    const matches: Array<{
      profile: MemberVerificationAdminProfile;
      score: number;
      updatedAt: number;
      id: string;
    }> = [];

    for (const row of scanned as ProfileDoc[]) {
      if (row.membershipDeletedAt) continue;
      const classification = classifyMemberVerificationRow(row);
      if (classification.bucket !== expectedBucket) continue;
      const match = search
        ? findMemberVerificationSearchMatch(row, search, {
            currentUsername: usernames.get(row.clerkUserId),
            legacyUsername: row.plpUsername,
          })
        : null;
      if (search && !match) continue;
      matches.push({
        profile: publicSafeMemberVerificationProfile(row, classification),
        score: match?.score ?? 0,
        updatedAt: row.updatedAt,
        id: String(row._id),
      });
    }
    matches.sort(
      (left, right) =>
        left.score - right.score ||
        right.updatedAt - left.updatedAt ||
        left.id.localeCompare(right.id),
    );
    const rows = matches.slice(offset, offset + pageSize).map(({ profile }) => profile);
    const hasMore = offset + rows.length < matches.length;

    return {
      rows,
      nextCursor: hasMore
        ? memberVerificationCursor(section, search, offset + rows.length)
        : null,
      hasMore,
      totalMatched: matches.length,
      scannedCount: scanned.length,
      isDone: !hasMore,
      capped: scanned.length === MEMBER_VERIFICATION_SCAN_LIMIT,
    };
  }

  // Temporary legacy response for the already-deployed frontend. Phase 4A
  // frontend calls always include `section`, so this expensive path stops
  // receiving reactive traffic after the backward-compatible rollout.
  const allRows = ((await ctx.db.query("profiles").collect()) as ProfileDoc[]).filter((row) => !row.membershipDeletedAt);
  const signedUsers = (await ctx.db.query("signedUsers").collect()) as SignedUserDoc[];
  const profileUpdateRequests = (await ctx.db
    .query("profileUpdateRequests")
    .withIndex("by_status", (q) => q.eq("status", "pending"))
    .collect()) as ProfileUpdateRequestDoc[];
  return buildMemberVerificationDashboard(allRows, {
    search: args.search,
    limit: args.limit,
    signedUsers,
    profileUpdateRequests,
  });
}

export async function getMemberVerificationCountsImpl(ctx: QueryCtx) {
  const [rows, pendingUpdates] = await Promise.all([
    ctx.db
      .query("profiles")
      .withIndex("by_updatedAt")
      .order("desc")
      .take(MEMBER_VERIFICATION_SCAN_LIMIT),
    ctx.db
      .query("profileUpdateRequests")
      .withIndex("by_status", (q) => q.eq("status", "pending"))
      .take(MEMBER_VERIFICATION_SCAN_LIMIT),
  ]);
  const visiblePendingUpdates = (
    await Promise.all(
      (pendingUpdates as ProfileUpdateRequestDoc[]).map(async (request) =>
        isVisibleProfileUpdate((await ctx.db.get(request.profileId)) as ProfileDoc | null),
      ),
    )
  ).filter(Boolean).length;
  const counts = {
    needsUpdate: 0,
    pendingReview: 0,
    profileUpdates: visiblePendingUpdates,
    needsReview: 0,
    verified: 0,
    rejected: 0,
    banned: 0,
  };
  for (const row of rows as ProfileDoc[]) {
    if (row.membershipDeletedAt) continue;
    const bucket = classifyMemberVerificationRow(row).bucket;
    if (bucket === "needs_update") counts.needsUpdate += 1;
    if (bucket === "pending_review") counts.pendingReview += 1;
    if (bucket === "needs_review") counts.needsReview += 1;
    if (bucket === "verified_member") counts.verified += 1;
    if (bucket === "rejected") counts.rejected += 1;
    if (bucket === "banned") counts.banned += 1;
  }
  return {
    ...counts,
    authoritative:
      rows.length < MEMBER_VERIFICATION_SCAN_LIMIT &&
      pendingUpdates.length < MEMBER_VERIFICATION_SCAN_LIMIT,
    capped:
      rows.length >= MEMBER_VERIFICATION_SCAN_LIMIT ||
      pendingUpdates.length >= MEMBER_VERIFICATION_SCAN_LIMIT,
    scanLimit: MEMBER_VERIFICATION_SCAN_LIMIT,
  };
}

export async function getExistingUserImpactReportImpl(ctx: QueryCtx) {
  const rows = ((await ctx.db.query("profiles").collect()) as ProfileDoc[]).filter((row) => !row.membershipDeletedAt);
  return getExistingUserImpact(rows);
}

const MEMBER_VERIFICATION_SCAN_LIMIT = 2_000;

type MemberVerificationSection =
  | "update"
  | "pending"
  | "updates"
  | "needs"
  | "verified"
  | "rejected"
  | "banned";

function memberVerificationEmptyPage(scannedCount = 0) {
  return {
    rows: [],
    nextCursor: null,
    hasMore: false,
    totalMatched: 0,
    scannedCount,
    isDone: true,
    capped: false,
  };
}

function memberVerificationCursor(
  section: MemberVerificationSection,
  search: string,
  offset: number,
): string {
  return `mv1:${section}:${encodeURIComponent(search)}:${offset}`;
}

function parseMemberVerificationCursor(
  cursor: string | undefined,
  section: MemberVerificationSection,
  search: string,
): number | null {
  if (!cursor) return 0;
  const match = /^mv1:([^:]+):([^:]*):(\d+)$/.exec(cursor);
  if (!match) return null;
  try {
    const offset = Number(match[3]);
    return match[1] === section &&
      decodeURIComponent(match[2]) === search &&
      Number.isSafeInteger(offset)
      ? offset
      : null;
  } catch {
    return null;
  }
}

function isVisibleProfileUpdate(profile: ProfileDoc | null): profile is ProfileDoc {
  return Boolean(
    profile &&
    storedMemberStatus(profile) === "verified_member" &&
    profile.moderationStatus !== "blocked",
  );
}

function signedUsernameByClerkId(rows: SignedUserDoc[]) {
  return new Map(
    rows.flatMap((row) => (row.username ? [[row.clerkUserId, row.username] as const] : [])),
  );
}
