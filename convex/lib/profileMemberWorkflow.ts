import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import type { ProfileDoc } from "./profileModel";
import { createAdminOperationalNotifications } from "../notifications";
import { enqueueHermesOperationalEvent } from "../hermesOps";

export async function notifyAdminPendingReview(
  ctx: MutationCtx,
  profileId: Id<"profiles">,
  displayName: string | undefined,
  eventReference: string,
) {
  const cleanName = displayName?.trim();
  const safeName = cleanName && !/[<>\u0000-\u001f\u007f]/.test(cleanName) ? cleanName : "Member";
  const deepLink = "/admin/member-verification?section=pending";
  const dedupeKey = `member-pending-review:${String(profileId)}:${eventReference}`;
  const result = await createAdminOperationalNotifications(ctx, {
    title: "Member baru menunggu verifikasi",
    body: `${safeName} masuk ke Pending Review dan menunggu pemeriksaan admin.`,
    action: {
      kind: "internal_route",
      label: "Review Member",
      target: deepLink,
    },
    sourceType: "member_verification",
    sourceReference: String(profileId),
    dedupeKey,
  });
  await enqueueHermesOperationalEvent(ctx, {
    eventType: "member_pending_review",
    dedupeKey,
    displayName: safeName,
    deepLink,
  });
  return result;
}


const WAITING_WHATSAPP_RECONCILIATION = "WAITING_WHATSAPP_RECONCILIATION" as const;


export function waitingReconciliationPatch(now: number, reason: string) {
  return {
    whatsappReconciliationState: WAITING_WHATSAPP_RECONCILIATION,
    whatsappReconciliationRequestedAt: now,
    whatsappReconciliationLastCheckedAt: undefined,
    whatsappReconciliationReason: reason,
    whatsappMembershipProofAt: undefined,
    whatsappMembershipProofSource: undefined,
  };
}


export async function enqueueWhatsAppReconciliation(
  ctx: MutationCtx,
  profileId: Id<"profiles">,
  reason: string,
  now = Date.now(),
) {
  await ctx.db.patch(profileId, waitingReconciliationPatch(now, reason));
}


export async function isPrivilegedClerkUser(
  ctx: MutationCtx | QueryCtx,
  clerkUserId: string,
) {
  const cleanId = clerkUserId.trim();
  if (!cleanId) return false;
  const rows = await ctx.db
    .query("adminAccess")
    .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", cleanId))
    .collect();
  return rows.some(
    (row) => row.status === "active" && (row.role === "admin" || row.role === "superadmin"),
  );
}


export async function assertMemberAutomationTarget(ctx: MutationCtx, profile: ProfileDoc) {
  if (profile.membershipDeletedAt) {
    throw new ConvexError("Profil member telah dihapus.");
  }
  if (await isPrivilegedClerkUser(ctx, profile.clerkUserId)) {
    throw new ConvexError("Akun admin tidak diproses sebagai member.");
  }
}
