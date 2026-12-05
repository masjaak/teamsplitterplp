import { ConvexError } from "convex/values";
import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { enqueueHermesOperationalEvent } from "../hermesOps";
import { createAdminOperationalNotifications, resolveAdminOperationalNotifications } from "../notifications";
import type { ProfileDoc, ProfileUpdateRequestDoc } from "./profileModel";
import { storedMemberStatus } from "./profileMembershipPolicy";
import { waitingReconciliationPatch } from "./profileMemberWorkflow";
import { toIndexedPhoneField } from "./phoneIdentity";

export const REVIEWABLE_PROFILE_UPDATE_FIELDS = [
  "displayName",
  "discordUsername",
  "whatsappName",
  "ingameNickname",
  "ingameNicknameDisplay",
  "mobileLegendId",
  "mlbbId",
  "mlbbServer",
  "mlbbServerId",
  "mainRole",
  "secondaryRole",
  "currentRank",
  "currentRankStars",
  "usualPlayTime",
  "province",
  "provinceNormalized",
  "cityOrRegency",
  "cityOrRegencyNormalized",
  "district",
  "districtNormalized",
  "alreadyJoinedCommunityGroup",
  "referralName",
  "reasonToJoin",
  "cultureConsent",
  "maritalStatus",
  "eligibilityAttestedAt",
  "hasChildren",
  "discoverySource",
  "registrationMode",
  "allowNotifications",
  "avatar",
] as const;

export type ReviewableProfileUpdateField = (typeof REVIEWABLE_PROFILE_UPDATE_FIELDS)[number];

export function profileSnapshot(row: ProfileDoc): Record<ReviewableProfileUpdateField, unknown> {
  return Object.fromEntries(
    REVIEWABLE_PROFILE_UPDATE_FIELDS.map((field) => [field, row[field as keyof ProfileDoc]]),
  ) as Record<ReviewableProfileUpdateField, unknown>;
}

export function valuesEqual(a: unknown, b: unknown): boolean {
  return (a ?? undefined) === (b ?? undefined);
}

export function pickReviewableProposedChanges(
  row: ProfileDoc,
  proposed: Record<string, unknown>,
): {
  currentSnapshot: Record<string, unknown>;
  proposedChanges: Record<string, unknown>;
  changedFields: string[];
} {
  const currentSnapshot = profileSnapshot(row);
  const proposedChanges: Record<string, unknown> = {};
  const changedFields: string[] = [];

  for (const field of REVIEWABLE_PROFILE_UPDATE_FIELDS) {
    if (!(field in proposed)) continue;
    const next = proposed[field];
    if (valuesEqual(currentSnapshot[field], next)) continue;
    proposedChanges[field] = next;
    changedFields.push(field);
  }

  return { currentSnapshot, proposedChanges, changedFields };
}

export function buildProfileUpdateReviewRequest(input: {
  row: ProfileDoc;
  proposed: Record<string, unknown>;
}) {
  return pickReviewableProposedChanges(input.row, input.proposed);
}

export function buildProfileUpdateApprovalPatch(input: {
  request: Pick<ProfileUpdateRequestDoc, "proposedChanges">;
  now: number;
}) {
  const patch: Record<string, unknown> = { memberStatus: "verified_member", updatedAt: input.now };
  for (const field of REVIEWABLE_PROFILE_UPDATE_FIELDS) {
    if (field in input.request.proposedChanges) {
      patch[field] = input.request.proposedChanges[field];
    }
  }
  if ("whatsappName" in patch) {
    patch.whatsappPhoneNormalized = toIndexedPhoneField(patch.whatsappName);
  }
  return patch;
}

export async function createOrReplacePendingProfileUpdateRequest(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  row: ProfileDoc,
  proposed: Record<string, unknown>,
) {
  const payload = pickReviewableProposedChanges(row, proposed);
  if (payload.changedFields.length === 0) {
    return {
      ok: true,
      id: row._id,
      profileId: row._id,
      memberStatus: "verified_member",
      profileUpdateStatus: null,
    };
  }

  const now = Date.now();
  const existing = (await ctx.db
    .query("profileUpdateRequests")
    .withIndex("by_profileId_status", (q: any) =>
      q.eq("profileId", row._id).eq("status", "pending"),
    )
    .first()) as ProfileUpdateRequestDoc | null;

  if (existing) {
    await ctx.db.patch(existing._id, {
      currentSnapshot: payload.currentSnapshot,
      proposedChanges: payload.proposedChanges,
      changedFields: payload.changedFields,
      submittedAt: now,
      updatedAt: now,
    });
    return {
      ok: true,
      id: row._id,
      profileId: row._id,
      memberStatus: "verified_member",
      profileUpdateStatus: "pending",
      profileUpdateRequestId: existing._id,
    };
  }

  const requestId = await ctx.db.insert("profileUpdateRequests", {
    profileId: row._id,
    requestedByProfileId: row._id,
    currentSnapshot: payload.currentSnapshot,
    proposedChanges: payload.proposedChanges,
    changedFields: payload.changedFields,
    status: "pending",
    submittedAt: now,
    createdAt: now,
    updatedAt: now,
  });

  const cleanName = row.displayName?.trim();
  const safeName = cleanName && !/[<>\u0000-\u001f\u007f]/.test(cleanName) ? cleanName : "Member";
  const deepLink = "/admin/member-verification?section=updates";
  const dedupeKey = `profile-update:${String(row._id)}:${String(requestId)}`;
  await createAdminOperationalNotifications(ctx, {
    title: "Update profil menunggu review",
    body: `${safeName} mengirim perubahan profil yang membutuhkan verifikasi admin.`,
    action: {
      kind: "internal_route",
      label: "Review Profile Update",
      target: deepLink,
    },
    sourceType: "profile_update",
    sourceReference: String(requestId),
    dedupeKey,
  });
  await enqueueHermesOperationalEvent(ctx, {
    eventType: "profile_update_pending",
    dedupeKey,
    displayName: safeName,
    deepLink,
  });

  return {
    ok: true,
    id: row._id,
    profileId: row._id,
    memberStatus: "verified_member",
    profileUpdateStatus: "pending",
    profileUpdateRequestId: requestId,
  };
}

export async function approveProfileUpdateRequestImpl(ctx: MutationCtx, args: { requestId: Id<"profileUpdateRequests"> }, admin: { label?: string }) {
  const request = (await ctx.db.get(args.requestId)) as ProfileUpdateRequestDoc | null;
  if (!request) throw new ConvexError("Request update profile tidak ditemukan.");
  if (request.status !== "pending")
    throw new ConvexError("Request update profile sudah diproses.");
  const profile = (await ctx.db.get(request.profileId as never)) as ProfileDoc | null;
  if (!profile) throw new ConvexError("Profil tidak ditemukan.");
  if (storedMemberStatus(profile) !== "verified_member") {
    throw new ConvexError("Hanya update verified member yang bisa diapprove.");
  }
  if (profile.moderationStatus === "blocked") {
    throw new ConvexError("Blocked member tidak bisa diapprove update profile.");
  }

  const now = Date.now();
  const approvalPatch = buildProfileUpdateApprovalPatch({ request, now });
  await ctx.db.patch(profile._id as never, {
    ...approvalPatch,
    ...waitingReconciliationPatch(now, "profile_update_approved"),
  });
  await ctx.db.patch(args.requestId, {
    status: "approved",
    reviewedAt: now,
    reviewedBy: admin.label ?? "Admin PLP",
    updatedAt: now,
  });
  await ctx.db.insert("profileVerificationAuditLogs", {
    profileId: profile._id as never,
    action: "profile_update_approved",
    actorLabel: admin.label ?? "Admin PLP",
    beforeStatus: "verified_member",
    afterStatus: "verified_member",
    reason: request.changedFields.join(", ").slice(0, 500),
    createdAt: now,
  });
  await resolveAdminOperationalNotifications(ctx, {
    sourceType: "profile_update",
    sourceReference: String(args.requestId),
  });
  return { ok: true, requestId: args.requestId, profileId: profile._id, status: "approved" };
}

export async function rejectProfileUpdateRequestImpl(ctx: MutationCtx, args: { requestId: Id<"profileUpdateRequests">; reason?: string }, admin: { label?: string }) {
  const request = (await ctx.db.get(args.requestId)) as ProfileUpdateRequestDoc | null;
  if (!request) throw new ConvexError("Request update profile tidak ditemukan.");
  if (request.status !== "pending")
    throw new ConvexError("Request update profile sudah diproses.");
  const profile = (await ctx.db.get(request.profileId as never)) as ProfileDoc | null;
  if (!profile) throw new ConvexError("Profil tidak ditemukan.");
  const now = Date.now();
  const rejectionReason = args.reason?.trim() ? args.reason.trim().slice(0, 500) : undefined;
  await ctx.db.patch(args.requestId, {
    status: "rejected",
    reviewedAt: now,
    reviewedBy: admin.label ?? "Admin PLP",
    rejectionReason,
    updatedAt: now,
  });
  await ctx.db.insert("profileVerificationAuditLogs", {
    profileId: profile._id as never,
    action: "profile_update_rejected",
    actorLabel: admin.label ?? "Admin PLP",
    beforeStatus: "verified_member",
    afterStatus: "verified_member",
    reason: rejectionReason ?? request.changedFields.join(", ").slice(0, 500),
    createdAt: now,
  });
  await resolveAdminOperationalNotifications(ctx, {
    sourceType: "profile_update",
    sourceReference: String(args.requestId),
  });
  return { ok: true, requestId: args.requestId, profileId: profile._id, status: "rejected" };
}
