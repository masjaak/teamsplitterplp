import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { isValidCommunityInviteUrl, MAX_COMMUNITY_INVITE_RECIPIENTS, maskCommunityInviteUrl, normalizeCommunityInviteSettings, type CommunityInviteCampaignState } from "../communityInvites";

export const BATCH_SIZE = 50;

export const HARD_RECIPIENT_LIMIT = MAX_COMMUNITY_INVITE_RECIPIENTS;

export const CONTROLLED_RECIPIENT_LIMIT = 10;

export const PROFILE_SCAN_LIMIT = HARD_RECIPIENT_LIMIT + 1;

export const STATUS_LOOKUP_LIMIT = 2_000;

export const ACTIVE_CAMPAIGN_STATUSES = new Set<CommunityInviteCampaignState>([
  "queued",
  "sending",
  "completed",
]);

export const WEB_INVITATION_BATCH_LIMIT = 10;

export const WEB_INVITATION_JOB_PREFIX = "web-community-invite:";

export const WEB_INVITATION_EXPIRY_MS = 48 * 60 * 60 * 1000;

export type Campaign = Doc<"notificationCampaigns">;

export type Recipient = Doc<"notificationCampaignRecipients">;

export type Profile = Doc<"profiles">;

export type InviteSelectionStatus =
  | "all"
  | "Belum Diundang"
  | "Inbox Terkirim"
  | "Undangan Dibuka"
  | "Link Dibuka"
  | "Undangan Kedaluwarsa"
  | "Gagal Diproses";

export type ClaimSelectionStatus = "all" | "none" | "pending" | "confirmed" | "rejected";

export type InviteSelectionFilter = {
  search?: string;
  inviteStatus?: InviteSelectionStatus;
  claimStatus?: ClaimSelectionStatus;
};

export function effectiveRecipientLimit(recipientPolicy: "controlled_allowlist" | "admin_selected", configuredLimit: number) {
  return recipientPolicy === "admin_selected" ? HARD_RECIPIENT_LIMIT : configuredLimit;
}

export function plainText(value: string, label: string, max: number) {
  const clean = value.trim();
  if (
    !clean ||
    clean.length > max ||
    /<\/?[a-z][^>]*>/i.test(clean) ||
    /\b(?:https?:\/\/|www\.|chat\.whatsapp\.com\b)/i.test(clean)
  ) {
    throw new ConvexError(`${label} tidak valid.`);
  }
  return clean;
}

export function operationKey(value: string, label: string, max = 120) {
  const clean = value.trim();
  if (
    clean.length > max ||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{7,119}$/.test(clean)
  ) {
    throw new ConvexError(`${label} tidak valid.`);
  }
  return clean;
}

export function normalizeSelectionFilter(filter?: InviteSelectionFilter): InviteSelectionFilter {
  const search = filter?.search?.trim();
  if (search && search.length > 200) throw new ConvexError("Filter pencarian terlalu panjang.");
  return {
    search: search || undefined,
    inviteStatus: filter?.inviteStatus ?? "all",
    claimStatus: filter?.claimStatus ?? "all",
  };
}

export function validateDraft(input: {
  title: string;
  notificationTitle: string;
  body: string;
  inviteUrl: string;
  expiresAt?: number;
  recipientMode: "selected" | "all_eligible";
  selectedProfileIds?: Id<"profiles">[];
  selectionFilter?: InviteSelectionFilter;
  includePreviouslyInvited?: boolean;
}) {
  const expiresAt = input.expiresAt;
  if (expiresAt !== undefined && (!Number.isFinite(expiresAt) || expiresAt <= Date.now())) {
    throw new ConvexError("Tanggal kedaluwarsa harus di masa depan.");
  }
  if (!isValidCommunityInviteUrl(input.inviteUrl)) {
    throw new ConvexError("Link undangan harus berupa https://chat.whatsapp.com/<kode>.");
  }
  const selected = [...new Set((input.selectedProfileIds ?? []).map(String))];
  if (input.recipientMode === "selected" && selected.length === 0) {
    throw new ConvexError("Pilih minimal satu calon member.");
  }
  if (input.recipientMode === "selected" && selected.length > HARD_RECIPIENT_LIMIT) {
    throw new ConvexError("Pilihan penerima melebihi batas campaign.");
  }
  return {
    title: plainText(input.title, "Judul campaign", 100),
    notificationTitle: plainText(input.notificationTitle, "Judul Inbox", 100),
    body: plainText(input.body, "Pesan Inbox", 2_000),
    inviteUrl: input.inviteUrl.trim(),
    expiresAt,
    selectedProfileIds:
      input.recipientMode === "selected"
        ? (selected as Id<"profiles">[])
        : undefined,
    selectionFilter:
      input.recipientMode === "all_eligible"
        ? normalizeSelectionFilter(input.selectionFilter)
        : undefined,
  };
}

export function isExpired(campaign: Campaign, now = Date.now()) {
  return campaign.expiresAt !== undefined && campaign.expiresAt <= now;
}

export async function appendAudit(
  ctx: MutationCtx,
  campaignId: Id<"notificationCampaigns">,
  action: Doc<"communityInviteAuditLogs">["action"],
  actorLabel?: string,
  recipientCount?: number,
) {
  await ctx.db.insert("communityInviteAuditLogs", {
    campaignId,
    action,
    actorLabel,
    recipientCount,
    createdAt: Date.now(),
  });
}

export async function getSettings(ctx: QueryCtx | MutationCtx) {
  const settings = await ctx.db
    .query("communityInviteSettings")
    .withIndex("by_key", (q) => q.eq("key", "community_invite"))
    .unique();
  return normalizeCommunityInviteSettings(settings);
}

export function campaignProjection(campaign: Campaign) {
  return {
    campaignId: campaign._id,
    title: campaign.title,
    notificationTitle: campaign.notificationTitle,
    body: campaign.body,
    status: isExpired(campaign) && campaign.status !== "cancelled" ? "expired" : campaign.status,
    recipientMode: campaign.recipientMode,
    includePreviouslyInvited: campaign.includePreviouslyInvited === true,
    expiresAt: campaign.expiresAt ?? null,
    createdBy: campaign.createdBy,
    createdAt: campaign.createdAt,
    updatedAt: campaign.updatedAt,
    queuedAt: campaign.queuedAt ?? null,
    startedAt: campaign.startedAt ?? null,
    completedAt: campaign.completedAt ?? null,
    cancelledAt: campaign.cancelledAt ?? null,
    snapshotRecipientCount: campaign.snapshotRecipientCount ?? 0,
    processedCount: campaign.processedCount ?? 0,
    inboxCreatedCount: campaign.inboxCreatedCount ?? 0,
    inboxIdempotentCount: campaign.inboxIdempotentCount ?? 0,
    skippedCount: campaign.skippedCount ?? 0,
    lastErrorCategory: campaign.lastErrorCategory ?? null,
    maskedInviteUrl: maskCommunityInviteUrl(campaign.inviteUrl),
  };
}
