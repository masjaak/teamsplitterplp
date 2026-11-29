import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { isEligibleMemberProfile, requireCurrentClerkUserId } from "./authz";
import { evaluateCommunityInviteRecipient } from "./communityInvites";
import { notificationAction, notificationAttachment } from "./notificationContract";
import {
  isAllowedNotificationRoute,
  parseNotificationAction,
  safeExternalHttpsUrl,
  type NotificationAccessTier,
} from "../src/lib/notification-center";
import { hasUnsafeControlCharacter } from "../src/lib/internal-announcement-route";
import { isNotificationOperationEnabled } from "./lib/runtimeEnvironment";

export const notificationType = v.union(
  v.literal("system"),
  v.literal("announcement"),
  v.literal("verification"),
  v.literal("event"),
  v.literal("room"),
  v.literal("community_invite"),
);
export const notificationPriority = v.union(v.literal("normal"), v.literal("high"));
export const notificationActionType = v.union(
  v.literal("none"),
  v.literal("open_inbox"),
  v.literal("open_room"),
  v.literal("open_event"),
  v.literal("open_profile"),
  v.literal("community_invite"),
);
export const adminInboxFilter = v.union(
  v.literal("active"),
  v.literal("all"),
  v.literal("unread"),
  v.literal("resolved"),
);
export const failureCategory = v.union(
  v.literal("subscription_expired"),
  v.literal("permission_revoked"),
  v.literal("network_provider"),
  v.literal("vapid_auth"),
  v.literal("invalid_subscription"),
  v.literal("unknown_retryable"),
  v.literal("temporarily_failed"),
  v.literal("rate_limited"),
  v.literal("server_error"),
);

export const NOTIFICATION_RETENTION_MS = 48 * 60 * 60 * 1000;
const CLEANUP_NOTIFICATION_BATCH_SIZE = 20;
const CLEANUP_DELIVERY_BATCH_SIZE = 50;

export const createArgs = {
  recipientClerkUserId: v.string(),
  type: notificationType,
  title: v.string(),
  body: v.string(),
  priority: notificationPriority,
  actionType: notificationActionType,
  actionReference: v.optional(v.string()),
  sourceType: v.optional(v.string()),
  sourceReference: v.optional(v.string()),
  dedupeKey: v.optional(v.string()),
  expiresAt: v.optional(v.number()),
  action: v.optional(notificationAction),
  attachments: v.optional(v.array(notificationAttachment)),
  imageUrl: v.optional(v.string()),
  imageStorageId: v.optional(v.id("_storage")),
  schedulePush: v.optional(v.boolean()),
};

export type CreateNotificationInput = {
  recipientClerkUserId: string;
  type: Doc<"userNotifications">["type"];
  title: string;
  body: string;
  priority: Doc<"userNotifications">["priority"];
  actionType: Doc<"userNotifications">["actionType"];
  actionReference?: string;
  sourceType?: string;
  sourceReference?: string;
  dedupeKey?: string;
  expiresAt?: number;
  action?: {
    kind: "internal_route" | "secure_invite" | "external_https" | "secure_attachment";
    label: string;
    target?: string;
    attachmentIndex?: number;
  };
  attachments?: Array<{
    kind: "external_link" | "internal_resource" | "secure_file" | "image" | "secure_invite";
    label: string;
    description?: string;
    target?: string;
    storageId?: Id<"_storage">;
    filename?: string;
    mimeType?: string;
    size?: number;
    expiresAt?: number;
  }>;
  imageUrl?: string;
  imageStorageId?: Id<"_storage">;
  schedulePush?: boolean;
};

type NotificationOwner = {
  profile: Doc<"profiles">;
  ownerKey: string;
};

export async function resolveCanonicalNotificationOwner(
  ctx: MutationCtx | QueryCtx,
  input: Doc<"profiles"> | string,
): Promise<NotificationOwner | null> {
  const ownerKey = (typeof input === "string" ? input : input.clerkUserId).trim();
  if (!ownerKey) return null;
  const profiles = await ctx.db
    .query("profiles")
    .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", ownerKey))
    .take(2);
  if (profiles.length !== 1 || (typeof input !== "string" && profiles[0]._id !== input._id)) {
    return null;
  }
  return { profile: profiles[0], ownerKey };
}

export const safeReference = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;
const htmlTag = /<\/?[a-z][^>]*>/i;

export function notificationEffectiveExpiresAt(input: { createdAt: number; expiresAt?: number }) {
  return input.expiresAt ?? input.createdAt + NOTIFICATION_RETENTION_MS;
}

export function notificationIsExpired(
  input: { createdAt: number; expiresAt?: number },
  now = Date.now(),
) {
  return now >= notificationEffectiveExpiresAt(input);
}

export function isAdminNotificationUnread(input: {
  readAt?: number | null;
  resolvedAt?: number | null;
}) {
  return input.readAt == null && input.resolvedAt == null;
}

export function notificationExpiryAt(createdAt: number, requestedExpiresAt?: number) {
  if (
    requestedExpiresAt !== undefined &&
    (!Number.isFinite(requestedExpiresAt) || requestedExpiresAt <= createdAt)
  ) {
    throw new ConvexError("Waktu kedaluwarsa notifikasi tidak valid.");
  }
  return Math.min(
    requestedExpiresAt ?? createdAt + NOTIFICATION_RETENTION_MS,
    createdAt + NOTIFICATION_RETENTION_MS,
  );
}

export function requiredText(value: string, label: string, max: number) {
  const clean = value.trim();
  if (
    !clean ||
    clean.length > max ||
    htmlTag.test(clean) ||
    hasUnsafeControlCharacter(clean.replaceAll("\n", ""))
  ) {
    throw new ConvexError(`${label} notifikasi tidak valid.`);
  }
  return clean;
}

export function optionalReference(value: string | undefined, label: string, max = 160) {
  const clean = value?.trim();
  if (!clean) return undefined;
  if (clean.length > max || clean.includes("//") || !safeReference.test(clean)) {
    throw new ConvexError(`${label} notifikasi tidak valid.`);
  }
  return clean;
}

function validateAction(actionType: CreateNotificationInput["actionType"], reference?: string) {
  const clean = optionalReference(reference, "Referensi aksi", 120);
  if (actionType === "open_room" && !clean) {
    throw new ConvexError("Referensi Room wajib tersedia.");
  }
  if (clean && actionType !== "open_room" && actionType !== "open_event") {
    throw new ConvexError("Aksi notifikasi tidak menerima referensi.");
  }
  return clean;
}

export function notificationAccessTier(profile: Doc<"profiles">): NotificationAccessTier {
  return profile.memberStatus === "pending_review" || profile.memberStatus === "needs_review"
    ? "pending_review"
    : "verified_member";
}

export function validateCanonicalAction(
  action: CreateNotificationInput["action"],
  attachmentCount: number,
  accessTier: NotificationAccessTier = "verified_member",
) {
  if (!action) return undefined;
  const label = requiredText(action.label, "Label aksi", 80);
  if (action.kind === "internal_route") {
    const target = action.target?.trim();
    if (!target || !isAllowedNotificationRoute(target, accessTier)) {
      throw new ConvexError("Route aksi notifikasi tidak didukung.");
    }
    return { kind: action.kind, label, target } as const;
  }
  if (action.kind === "external_https") {
    const external = safeExternalHttpsUrl(action.target);
    if (!external) throw new ConvexError("URL aksi notifikasi tidak aman.");
    return { kind: action.kind, label, target: external.target } as const;
  }
  if (action.kind === "secure_attachment") {
    const attachmentIndex = action.attachmentIndex;
    if (
      !Number.isInteger(attachmentIndex) ||
      attachmentIndex === undefined ||
      attachmentIndex < 0 ||
      attachmentIndex >= attachmentCount
    ) {
      throw new ConvexError("Referensi attachment notifikasi tidak valid.");
    }
    return { kind: action.kind, label, attachmentIndex } as const;
  }
  if (action.target !== undefined || action.attachmentIndex !== undefined) {
    throw new ConvexError("Aksi secure invite tidak menerima target.");
  }
  return { kind: action.kind, label } as const;
}

function optionalBoundedText(value: string | undefined, label: string, max: number) {
  if (value === undefined) return undefined;
  const clean = value.trim();
  if (!clean || clean.length > max || htmlTag.test(clean)) {
    throw new ConvexError(`${label} attachment tidak valid.`);
  }
  return clean;
}

function validateAttachments(
  attachments: CreateNotificationInput["attachments"],
  createdAt: number,
) {
  if (!attachments) return undefined;
  if (attachments.length > 5) throw new ConvexError("Maksimal 5 attachment per notifikasi.");
  return attachments.map((attachment) => {
    const label = requiredText(attachment.label, "Label attachment", 80);
    const description = optionalBoundedText(attachment.description, "Deskripsi", 240);
    const filename = optionalBoundedText(attachment.filename, "Nama file", 160);
    const mimeType = optionalBoundedText(attachment.mimeType, "MIME type", 100);
    const expiresAt = attachment.expiresAt;
    if (expiresAt !== undefined && (!Number.isFinite(expiresAt) || expiresAt <= createdAt)) {
      throw new ConvexError("Waktu kedaluwarsa attachment tidak valid.");
    }
    if (
      attachment.size !== undefined &&
      (!Number.isFinite(attachment.size) || attachment.size < 0)
    ) {
      throw new ConvexError("Ukuran attachment tidak valid.");
    }
    let target: string | undefined;
    if (attachment.kind === "external_link") {
      const external = safeExternalHttpsUrl(attachment.target);
      if (!external) throw new ConvexError("URL attachment tidak aman.");
      target = external.target;
    } else if (attachment.kind === "internal_resource") {
      target = attachment.target?.trim();
      if (!target || !isAllowedNotificationRoute(target, "verified_member")) {
        throw new ConvexError("Route attachment tidak didukung.");
      }
    } else if (
      (attachment.kind === "secure_file" || attachment.kind === "image") &&
      !attachment.storageId
    ) {
      throw new ConvexError("File attachment tidak tersedia.");
    } else if (
      attachment.kind === "secure_invite" &&
      (attachment.target !== undefined || attachment.storageId !== undefined)
    ) {
      throw new ConvexError("Secure invite attachment tidak menerima target.");
    }
    return {
      kind: attachment.kind,
      label,
      description,
      target,
      storageId: attachment.storageId,
      filename,
      mimeType,
      size: attachment.size,
      expiresAt,
    };
  });
}

export function canReceiveVerificationNotification(profile: Doc<"profiles"> | null) {
  return Boolean(
    profile &&
    profile.memberStatus !== "rejected" &&
    profile.memberStatus !== "banned" &&
    profile.moderationStatus !== "blocked" &&
    profile.moderationStatus !== "security_review" &&
    profile.participationStatus === "active",
  );
}

export function canReceiveAnnouncementNotification(
  profile: {
    memberStatus?: string;
    moderationStatus?: string;
    participationStatus?: string;
  } | null,
) {
  return Boolean(
    profile &&
    (profile.memberStatus === "verified_member" ||
      profile.memberStatus === "pending_review" ||
      profile.memberStatus === "needs_review") &&
    profile.moderationStatus !== "blocked" &&
    profile.moderationStatus !== "security_review" &&
    profile.participationStatus === "active",
  );
}

export function canReceiveNotification(
  profile: Doc<"profiles">,
  type: CreateNotificationInput["type"],
) {
  if (type === "announcement") return canReceiveAnnouncementNotification(profile);
  if (type === "community_invite") {
    return evaluateCommunityInviteRecipient(profile).status === "eligible";
  }
  if (type === "verification") return canReceiveVerificationNotification(profile);
  return isEligibleMemberProfile(profile);
}

export async function createNotification(ctx: MutationCtx, input: CreateNotificationInput) {
  const owner = await resolveCanonicalNotificationOwner(ctx, input.recipientClerkUserId);
  if (!owner) throw new ConvexError("Penerima notifikasi tidak valid.");
  const { ownerKey: recipientClerkUserId, profile } = owner;
  const canReceive = canReceiveNotification(profile, input.type);
  if (!canReceive) {
    throw new ConvexError("Penerima notifikasi tidak tersedia.");
  }

  const dedupeKey = optionalReference(input.dedupeKey, "Dedupe key");
  if (dedupeKey) {
    const existing = await ctx.db
      .query("userNotifications")
      .withIndex("by_recipient_dedupeKey", (q) =>
        q.eq("recipientClerkUserId", recipientClerkUserId).eq("dedupeKey", dedupeKey),
      )
      .first();
    if (existing) return { notificationId: existing._id, created: false as const };
  }

  const title = requiredText(input.title, "Judul", 100);
  const body = requiredText(input.body, "Isi", 2_000);
  const actionReference = validateAction(input.actionType, input.actionReference);
  const sourceType = optionalReference(input.sourceType, "Tipe sumber", 80);
  const sourceReference = optionalReference(input.sourceReference, "Referensi sumber");
  const createdAt = Date.now();
  const expiresAt = notificationExpiryAt(createdAt, input.expiresAt);
  const attachments = validateAttachments(input.attachments, createdAt);
  const action = validateCanonicalAction(input.action, attachments?.length ?? 0);
  const notificationId = await ctx.db.insert("userNotifications", {
    recipientClerkUserId,
    type: input.type,
    title,
    body,
    priority: input.priority,
    actionType: input.actionType,
    actionReference,
    sourceType,
    sourceReference,
    dedupeKey,
    action,
    attachments,
    imageUrl: input.imageUrl,
    imageStorageId: input.imageStorageId,
    createdAt,
    expiresAt,
    pushDeliveryStatus: "queued",
  });
  if (input.schedulePush !== false && isNotificationOperationEnabled()) {
    await ctx.scheduler.runAfter(0, internal.notificationActions.deliverNotification, {
      notificationId,
    });
  }
  return { notificationId, created: true as const };
}

export async function requireInboxOwner(ctx: MutationCtx | QueryCtx) {
  const clerkUserId = await requireCurrentClerkUserId(ctx);
  const owner = await resolveCanonicalNotificationOwner(ctx, clerkUserId);
  const profile = owner?.profile;
  if (
    !owner ||
    !profile ||
    profile.memberStatus === "rejected" ||
    profile.memberStatus === "banned" ||
    profile.moderationStatus === "blocked" ||
    profile.moderationStatus === "security_review" ||
    profile.participationStatus !== "active"
  ) {
    throw new ConvexError("Akses Inbox belum tersedia.");
  }
  return owner;
}

export function projectListRow(row: Doc<"userNotifications">) {
  return {
    notificationId: row._id,
    type: row.type,
    title: row.title,
    bodyPreview: row.body.length > 160 ? `${row.body.slice(0, 159).trim()}…` : row.body,
    priority: row.priority,
    actionType: row.actionType,
    actionReference: row.actionReference ?? null,
    createdAt: row.createdAt,
    readAt: row.readAt ?? null,
    expiresAt: row.expiresAt ?? null,
  };
}

export function projectDetail(row: Doc<"userNotifications">) {
  return {
    ...projectListRow(row),
    body: row.body,
  };
}

export function projectCanonicalDetail(
  row: Doc<"userNotifications">,
  accessTier: NotificationAccessTier,
) {
  const action = parseNotificationAction(row.action, accessTier);
  const imageUrl = row.imageUrl?.startsWith("/")
    ? row.imageUrl
    : safeExternalHttpsUrl(row.imageUrl)?.target;
  const attachments = (row.attachments ?? []).map((attachment, attachmentIndex) => {
    const target =
      attachment.kind === "external_link" ||
      (attachment.kind === "internal_resource" &&
        attachment.target &&
        isAllowedNotificationRoute(attachment.target, accessTier))
        ? attachment.target
        : undefined;
    return {
      kind: attachment.kind,
      label: attachment.label,
      description: attachment.description,
      target,
      attachmentIndex,
      filename: attachment.filename,
      mimeType: attachment.mimeType,
      size: attachment.size,
      expiresAt: attachment.expiresAt,
    };
  });
  return {
    ...projectDetail(row),
    action,
    actionUnavailable: Boolean(row.action && !action),
    attachments,
    imageUrl: imageUrl ?? null,
    accessTier,
  };
}

export type NotificationId = Id<"userNotifications">;

/** One verification note to one member for an admin decision that already succeeded; never throws. */
export async function notifyMemberProfile(
  ctx: MutationCtx,
  profileId: Id<"profiles">,
  note: Pick<CreateNotificationInput, "title" | "body" | "actionType" | "actionReference" | "sourceType" | "sourceReference" | "dedupeKey">,
) {
  const profile = await ctx.db.get(profileId);
  const owner = profile ? await resolveCanonicalNotificationOwner(ctx, profile) : null;
  if (!owner || !canReceiveNotification(owner.profile, "verification")) return false;
  try {
    await createNotification(ctx, { ...note, recipientClerkUserId: owner.ownerKey, type: "verification", priority: "normal" });
    return true;
  } catch {
    return false;
  }
}
