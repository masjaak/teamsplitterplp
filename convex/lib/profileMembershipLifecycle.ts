import { ConvexError } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { assertMemberAutomationTarget } from "./profileMemberWorkflow";

export async function setMemberDeactivationImpl(
  ctx: MutationCtx,
  args: { profileId: Id<"profiles">; expectedUpdatedAt: number; deactivated: boolean; reason: string },
  admin: { adminId: Id<"admins">; label?: string },
) {
  const reason = args.reason.trim();
  if (!reason || reason.length > 500) throw new ConvexError("Alasan wajib diisi (maksimal 500 karakter).");
  const profile = await ctx.db.get(args.profileId);
  if (!profile) throw new ConvexError("Profil tidak ditemukan.");
  await assertMemberAutomationTarget(ctx, profile);
  if (profile.updatedAt !== args.expectedUpdatedAt) throw new ConvexError("Data member telah berubah. Tinjau kembali sebelum melanjutkan.");
  if (Boolean(profile.membershipDeactivatedAt) === args.deactivated) throw new ConvexError("Status keanggotaan tidak berubah.");
  const now = Math.max(Date.now(), profile.updatedAt + 1);
  await ctx.db.patch(profile._id, {
    membershipDeactivatedAt: args.deactivated ? now : undefined,
    updatedAt: now,
  });
  await ctx.db.insert("profileVerificationAuditLogs", {
    profileId: profile._id, action: args.deactivated ? "membership_deactivated" : "membership_reactivated",
    actorLabel: admin.label ?? "Admin PLP", actorAdminId: admin.adminId, reason, createdAt: now,
  });
  return { ok: true as const, deactivated: args.deactivated, updatedAt: now };
}
