import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { requireAdmin, requireAdminCapability } from "./admin_auth";
import { isEligibleMemberProfile, requireCurrentClerkUserId } from "./authz";
import { evaluateCommunityInviteRecipient } from "./communityInvites";
import { notificationAction, notificationAttachment } from "./notificationContract";
import {
  isAllowedNotificationRoute,
  parseNotificationAction,
  safeExternalHttpsUrl,
  type NotificationAccessTier,
} from "../src/lib/notification-center";
import {
  hasUnsafeControlCharacter,
  normalizeAnnouncementRoute,
} from "../src/lib/internal-announcement-route";

const notificationType = v.union(
  v.literal("system"),
  v.literal("announcement"),
  v.literal("verification"),
  v.literal("event"),
  v.literal("room"),
  v.literal("community_invite"),
);
const notificationPriority = v.union(v.literal("normal"), v.literal("high"));
const notificationActionType = v.union(
  v.literal("none"),
  v.literal("open_inbox"),
  v.literal("open_room"),
  v.literal("open_event"),
  v.literal("open_profile"),
  v.literal("community_invite"),
);
const adminInboxFilter = v.union(
  v.literal("active"),
  v.literal("all"),
  v.literal("unread"),
  v.literal("resolved"),
);
const failureCategory = v.union(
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

const createArgs = {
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

type CreateNotificationInput = {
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

const safeReference = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;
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

function notificationExpiryAt(createdAt: number, requestedExpiresAt?: number) {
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

function requiredText(value: string, label: string, max: number) {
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

function optionalReference(value: string | undefined, label: string, max = 160) {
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

function notificationAccessTier(profile: Doc<"profiles">): NotificationAccessTier {
  return profile.memberStatus === "pending_review" || profile.memberStatus === "needs_review"
    ? "pending_review"
    : "verified_member";
}

function validateCanonicalAction(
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

function canReceiveNotification(profile: Doc<"profiles">, type: CreateNotificationInput["type"]) {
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
  if (input.schedulePush !== false) {
    await ctx.scheduler.runAfter(0, internal.notificationActions.deliverNotification, {
      notificationId,
    });
  }
  return { notificationId, created: true as const };
}

type AdminOperationalNotificationInput = {
  title: string;
  body: string;
  action: NonNullable<CreateNotificationInput["action"]>;
  sourceType: string;
  sourceReference: string;
  dedupeKey: string;
};

export async function createAdminOperationalNotifications(
  ctx: MutationCtx,
  input: AdminOperationalNotificationInput,
) {
  const title = requiredText(input.title, "Judul", 100);
  const body = requiredText(input.body, "Isi", 2_000);
  const sourceType = optionalReference(input.sourceType, "Tipe sumber", 80);
  const sourceReference = optionalReference(input.sourceReference, "Referensi sumber");
  const dedupeKey = optionalReference(input.dedupeKey, "Dedupe key");
  const action = validateCanonicalAction(input.action, 0, "admin");
  const createdAt = Date.now();
  const expiresAt = notificationExpiryAt(createdAt);
  let created = 0;

  // ponytail: one bounded scan is enough for the current admin count; add a
  // paginated recipient job only when the admin roster becomes large.
  const activeAccess = await ctx.db
    .query("adminAccess")
    .withIndex("by_status", (q) => q.eq("status", "active"))
    .collect();
  const eligibleAdminIds = new Set(
    activeAccess
      .filter(
        (access) => access.role === "superadmin" || access.permissions.includes("member_review"),
      )
      .map((access) => String(access.adminId)),
  );
  const admins = (await ctx.db.query("admins").collect()).filter(
    (admin) => eligibleAdminIds.has(String(admin._id)),
  );
  for (const admin of admins) {
    const existing = await ctx.db
      .query("userNotifications")
      .withIndex("by_recipientAdminId_dedupeKey", (q) =>
        q.eq("recipientAdminId", admin._id).eq("dedupeKey", dedupeKey),
      )
      .first();
    if (existing) continue;
    await ctx.db.insert("userNotifications", {
      recipientClerkUserId: `admin:${String(admin._id)}`,
      recipientAdminId: admin._id,
      type: "verification",
      title,
      body,
      priority: "high",
      actionType: "none",
      sourceType,
      sourceReference,
      dedupeKey,
      action,
      createdAt,
      expiresAt,
    });
    created += 1;
  }
  return { created };
}

export async function resolveAdminOperationalNotifications(
  ctx: MutationCtx,
  input: { sourceType: string; sourceReference: string },
) {
  const rows = await ctx.db
    .query("userNotifications")
    .withIndex("by_sourceType_sourceReference", (q) =>
      q.eq("sourceType", input.sourceType).eq("sourceReference", input.sourceReference),
    )
    .collect();
  const resolvedAt = Date.now();
  let resolved = 0;
  for (const row of rows) {
    if (row.recipientAdminId === undefined || row.resolvedAt !== undefined) continue;
    await ctx.db.patch(row._id, { resolvedAt });
    resolved += 1;
  }
  return { resolved };
}

export async function resolveMemberReviewNotifications(
  ctx: MutationCtx,
  profileId: Id<"profiles">,
) {
  const auditRows = await ctx.db
    .query("profileVerificationAuditLogs")
    .withIndex("by_profileId_createdAt", (q) => q.eq("profileId", profileId))
    .collect();
  const references = new Set([String(profileId), ...auditRows.map((row) => String(row._id))]);
  let resolved = 0;
  for (const sourceReference of references) {
    resolved += (
      await resolveAdminOperationalNotifications(ctx, {
        sourceType: "member_verification",
        sourceReference,
      })
    ).resolved;
  }
  return { resolved };
}

type AdminActionableSourceType = "member_verification" | "profile_update" | "join_claim";

function isAdminActionableSourceType(
  value: string | undefined,
): value is AdminActionableSourceType {
  return value === "member_verification" || value === "profile_update" || value === "join_claim";
}

async function isAdminNotificationTargetActionable(
  ctx: MutationCtx,
  sourceType: AdminActionableSourceType,
  sourceReference: string,
): Promise<boolean | null> {
  if (!safeReference.test(sourceReference)) return null;

  try {
    if (sourceType === "member_verification") {
      const profile = await ctx.db.get(sourceReference as Id<"profiles">);
      if (profile) return profile.memberStatus === "pending_review";

      // Older rows used the profile audit id as the correlation reference.
      const audit = await ctx.db.get(sourceReference as Id<"profileVerificationAuditLogs">);
      if (!audit) return null;
      const profileFromAudit = await ctx.db.get(audit.profileId);
      return profileFromAudit ? profileFromAudit.memberStatus === "pending_review" : null;
    }

    if (sourceType === "profile_update") {
      const request = await ctx.db.get(sourceReference as Id<"profileUpdateRequests">);
      return request ? request.status === "pending" : null;
    }

    const claim = await ctx.db.get(sourceReference as Id<"communityInviteJoinClaims">);
    return claim ? claim.status === "pending" : null;
  } catch {
    return null;
  }
}

export const _internalReconcileAdminOperationalNotifications = internalMutation({
  args: {},
  handler: async (ctx) => {
    // ponytail: query the admin index per known account; avoid scanning member
    // Inbox history and add a cursor job only if the admin count outgrows limits.
    const admins = await ctx.db.query("admins").collect();
    const rows = [];
    for (const admin of admins) {
      const adminRows = await ctx.db
        .query("userNotifications")
        .withIndex("by_recipientAdminId_createdAt", (q) => q.eq("recipientAdminId", admin._id))
        .collect();
      rows.push(...adminRows.filter((row) => row.resolvedAt === undefined));
    }
    const stateCache = new Map<string, boolean | null>();
    const resolvedAt = Date.now();
    let resolved = 0;
    let alreadyValid = 0;
    let unreconcilableLegacy = 0;

    for (const row of rows) {
      const sourceType = row.sourceType;
      const sourceReference = row.sourceReference;
      if (!sourceReference || !isAdminActionableSourceType(sourceType)) {
        unreconcilableLegacy += 1;
        continue;
      }

      const cacheKey = `${sourceType}:${sourceReference}`;
      let actionable = stateCache.get(cacheKey);
      if (actionable === undefined) {
        actionable = await isAdminNotificationTargetActionable(ctx, sourceType, sourceReference);
        stateCache.set(cacheKey, actionable);
      }
      if (actionable === null) {
        unreconcilableLegacy += 1;
      } else if (actionable) {
        alreadyValid += 1;
      } else {
        await ctx.db.patch(row._id, { resolvedAt });
        resolved += 1;
      }
    }

    return {
      inspected: rows.length,
      resolved,
      alreadyValid,
      unreconcilableLegacy,
      failures: 0,
    };
  },
});

async function requireInboxOwner(ctx: MutationCtx | QueryCtx) {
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

function resolveAnnouncementAction(link: string | undefined): {
  link?: string;
  actionType: CreateNotificationInput["actionType"];
  actionReference?: string;
  action?: CreateNotificationInput["action"];
} {
  const clean = link?.trim();
  if (!clean) return { actionType: "open_inbox" };
  const normalized = normalizeAnnouncementRoute(
    clean,
    process.env.APP_ORIGIN ?? "https://pakloginpak.web.id",
  );
  if (!normalized) {
    throw new ConvexError("Tujuan announcement harus berupa route internal yang didukung.");
  }
  const pathname = normalized.split(/[?#]/, 1)[0];
  const room = pathname.match(/^\/room\/([A-Za-z0-9][A-Za-z0-9._:-]{0,119})(?:\/bracket)?$/);
  const action = {
    kind: "internal_route" as const,
    label: room || pathname === "/room" ? "Buka Room" : "Buka",
    target: normalized,
  };
  if (room) {
    return {
      link: normalized,
      actionType: "open_room",
      actionReference: room[1],
      action,
    };
  }
  if (pathname === "/upcoming-event") {
    return { link: normalized, actionType: "open_event", action };
  }
  if (pathname === "/profile") {
    return { link: normalized, actionType: "open_profile", action };
  }
  return { link: normalized, actionType: "open_inbox", action };
}

async function createAuthorizedAdminTest(
  ctx: MutationCtx,
  args: {
    recipientClerkUserId: string;
    idempotencyKey: string;
    action?: CreateNotificationInput["action"];
    attachments?: CreateNotificationInput["attachments"];
    title?: string;
    body?: string;
    imageUrl?: string;
    imageStorageId?: Id<"_storage">;
  },
) {
  const idempotencyKey = requiredText(args.idempotencyKey, "Idempotency key", 120);
  const announcementTest = args.title !== undefined || args.body !== undefined;
  const result = await createNotification(ctx, {
    recipientClerkUserId: args.recipientClerkUserId,
    type: announcementTest ? "announcement" : "verification",
    title: announcementTest ? (args.title ?? "") : "Test Notifikasi Pak Login Pak",
    body: announcementTest
      ? (args.body ?? "")
      : "Notifikasi ini digunakan untuk memastikan Inbox dan push perangkatmu bekerja.",
    priority: "normal",
    actionType: "open_inbox",
    sourceType: "admin_test",
    sourceReference: idempotencyKey,
    dedupeKey: `admin-test:${idempotencyKey}`,
    action: args.action,
    attachments: args.attachments,
    imageUrl: announcementTest ? args.imageUrl : undefined,
    imageStorageId: announcementTest ? args.imageStorageId : undefined,
    schedulePush: false,
  });
  const subscriptionsFound = await ctx.db
    .query("pushSubscriptions")
    .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", args.recipientClerkUserId.trim()))
    .filter((q) => q.neq(q.field("isActive"), false))
    .take(50);
  return {
    notificationId: result.notificationId,
    inboxCreated: result.created,
    pushQueued: result.created,
    subscriptionsFound: subscriptionsFound.length,
  };
}

function projectListRow(row: Doc<"userNotifications">) {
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

function projectDetail(row: Doc<"userNotifications">) {
  return {
    ...projectListRow(row),
    body: row.body,
  };
}

function projectCanonicalDetail(row: Doc<"userNotifications">, accessTier: NotificationAccessTier) {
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

type AdminNotificationOwner = {
  adminId: Id<"admins">;
  role: string;
  permissions: string[];
};

async function resolveAdminNotificationOwner(
  ctx: QueryCtx | MutationCtx,
  adminToken: string,
): Promise<AdminNotificationOwner | null> {
  const session = await requireAdmin(ctx, adminToken);
  if (!session.adminId) return null;
  const accessRows = await ctx.db
    .query("adminAccess")
    .withIndex("by_adminId", (q) => q.eq("adminId", session.adminId!))
    .collect();
  const access = accessRows.length === 1 ? accessRows[0] : null;
  if (!access || access.status !== "active") return null;
  const admin = await ctx.db.get(session.adminId);
  if (!admin) return null;
  return { adminId: admin._id, role: access.role, permissions: access.permissions };
}

function canReadAdminNotification(
  owner: AdminNotificationOwner,
  row: Doc<"userNotifications">,
) {
  if (
    row.sourceType === "member_verification" ||
    row.sourceType === "profile_update" ||
    row.sourceType === "join_claim"
  ) {
    return owner.role === "superadmin" || owner.permissions.includes("member_review");
  }
  return true;
}

function projectAdminListRow(row: Doc<"userNotifications">) {
  const action = parseNotificationAction(row.action, "admin");
  return {
    ...projectListRow(row),
    sourceType: row.sourceType ?? null,
    sourceReference: row.sourceReference ?? null,
    resolvedAt: row.resolvedAt ?? null,
    action,
    actionUnavailable: Boolean(row.action && !action),
  };
}

export const _internalCreate = internalMutation({
  args: createArgs,
  handler: createNotification,
});

export const createAdminTestNotification = mutation({
  args: {
    adminToken: v.string(),
    recipientClerkUserId: v.string(),
    idempotencyKey: v.string(),
    action: v.optional(notificationAction),
    attachments: v.optional(v.array(notificationAttachment)),
    title: v.optional(v.string()),
    body: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    imageStorageId: v.optional(v.id("_storage")),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "announcements");
    return createAuthorizedAdminTest(ctx, args);
  },
});

export const _internalCreateAdminTestNotification = internalMutation({
  args: {
    adminToken: v.string(),
    recipientClerkUserId: v.string(),
    idempotencyKey: v.string(),
    action: v.optional(notificationAction),
    attachments: v.optional(v.array(notificationAttachment)),
    title: v.optional(v.string()),
    body: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    imageStorageId: v.optional(v.id("_storage")),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "announcements");
    return createAuthorizedAdminTest(ctx, args);
  },
});

export const listAdminMine = query({
  args: {
    adminToken: v.string(),
    filter: v.optional(adminInboxFilter),
    paginationOpts: v.optional(paginationOptsValidator),
  },
  handler: async (ctx, { adminToken, filter, paginationOpts }) => {
    const owner = await resolveAdminNotificationOwner(ctx, adminToken);
    if (!owner) {
      return { page: [], isDone: true, continueCursor: "" };
    }
    const requested = paginationOpts?.numItems ?? 20;
    const numItems = Math.min(Math.max(Math.floor(requested), 1), 50);
    const now = Date.now();
    const legacyExpiryCutoff = now - NOTIFICATION_RETENTION_MS;
    const lifecycleFilter = filter ?? "active";
    try {
      const result = await ctx.db
        .query("userNotifications")
        .withIndex("by_recipientAdminId_createdAt", (q) =>
          q.eq("recipientAdminId", owner.adminId),
        )
        .filter((q) => {
          const notExpired = q.or(
            q.gt(q.field("expiresAt"), now),
            q.and(
              q.eq(q.field("expiresAt"), undefined),
              q.gt(q.field("createdAt"), legacyExpiryCutoff),
            ),
          );
          if (lifecycleFilter === "active") {
            return q.and(notExpired, q.eq(q.field("resolvedAt"), undefined));
          }
          if (lifecycleFilter === "unread") {
            return q.and(
              notExpired,
              q.eq(q.field("readAt"), undefined),
              q.eq(q.field("resolvedAt"), undefined),
            );
          }
          if (lifecycleFilter === "resolved") {
            return q.and(notExpired, q.neq(q.field("resolvedAt"), undefined));
          }
          return notExpired;
        })
        .order("desc")
        .paginate({ numItems, cursor: paginationOpts?.cursor ?? null });
      return {
        ...result,
        page: result.page
          .filter((row) => canReadAdminNotification(owner, row))
          .map(projectAdminListRow),
      };
    } catch {
      throw new ConvexError("Cursor Admin Inbox tidak valid.");
    }
  },
});

export const adminUnreadSummary = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    const owner = await resolveAdminNotificationOwner(ctx, adminToken);
    if (!owner) return { count: 0, capped: false };
    const now = Date.now();
    const legacyExpiryCutoff = now - NOTIFICATION_RETENTION_MS;
    const rows = await ctx.db
      .query("userNotifications")
      .withIndex("by_recipientAdminId_readAt_createdAt", (q) =>
        q.eq("recipientAdminId", owner.adminId).eq("readAt", undefined),
      )
      .filter((q) =>
        q.and(
          q.or(
            q.gt(q.field("expiresAt"), now),
            q.and(
              q.eq(q.field("expiresAt"), undefined),
              q.gt(q.field("createdAt"), legacyExpiryCutoff),
            ),
          ),
          q.eq(q.field("resolvedAt"), undefined),
        ),
      )
      .order("desc")
      .take(100);
    const visibleUnread = rows.filter(
      (row) => canReadAdminNotification(owner, row) && isAdminNotificationUnread(row),
    );
    return { count: visibleUnread.length, capped: rows.length === 100 };
  },
});

export const markAdminRead = mutation({
  args: {
    adminToken: v.string(),
    notificationId: v.id("userNotifications"),
  },
  handler: async (ctx, { adminToken, notificationId }) => {
    await requireAdmin(ctx, adminToken);
    const owner = await resolveAdminNotificationOwner(ctx, adminToken);
    if (!owner) return null;
    const row = await ctx.db.get(notificationId);
    if (
      !row ||
      row.recipientAdminId !== owner.adminId ||
      !canReadAdminNotification(owner, row) ||
      notificationIsExpired(row)
    ) {
      return null;
    }
    if (row.readAt !== undefined) return { readAt: row.readAt };
    const readAt = Date.now();
    await ctx.db.patch(notificationId, { readAt });
    return { readAt };
  },
});

export const _internalCreateAnnouncement = internalMutation({
  args: {
    adminToken: v.string(),
    title: v.string(),
    body: v.string(),
    link: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    imageStorageId: v.optional(v.id("_storage")),
    idempotencyKey: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "announcements");
    const idempotencyKey = requiredText(args.idempotencyKey, "Idempotency key", 120);
    const existing = await ctx.db
      .query("pushAnnouncements")
      .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", idempotencyKey))
      .first();
    if (existing) {
      return {
        announcementId: existing._id,
        recipientCount: existing.recipientCount,
        inboxCreated: 0,
        pushQueued: 0,
        notificationIds: [] as Id<"userNotifications">[],
      };
    }

    const title = requiredText(args.title, "Judul", 100);
    const body = requiredText(args.body, "Isi", 300);
    const action = resolveAnnouncementAction(args.link);
    const profiles = await ctx.db.query("profiles").collect();
    const subscriptions = await ctx.db.query("pushSubscriptions").collect();
    const recipientClerkUserIds = [
      ...new Set(
        profiles
          .filter((profile) => canReceiveAnnouncementNotification(profile))
          .map((profile) => profile.clerkUserId),
      ),
    ];
    const activeSubscriptions = subscriptions.filter(
      (row) => row.isActive !== false && recipientClerkUserIds.includes(row.clerkUserId),
    );
    const pushReadyMembers = new Set(activeSubscriptions.map((row) => row.clerkUserId));
    const announcementId = await ctx.db.insert("pushAnnouncements", {
      title,
      body,
      link: action.link,
      imageUrl: args.imageUrl,
      imageStorageId: args.imageStorageId,
      recipientCount: recipientClerkUserIds.length,
      successCount: 0,
      failureCount: 0,
      inboxRecipientCount: recipientClerkUserIds.length,
      pushReadyMemberCount: pushReadyMembers.size,
      deviceAttemptCount: 0,
      noSubscriptionCount: recipientClerkUserIds.length - pushReadyMembers.size,
      invalidEndpointCount: 0,
      temporaryFailureCount: 0,
      configIncidentCount: 0,
      permanentFailureCount: 0,
      retryCount: 0,
      operationState: "queued",
      idempotencyKey,
      sentAt: Date.now(),
    });
    let inboxCreated = 0;
    const notificationIds: Id<"userNotifications">[] = [];
    for (const recipientClerkUserId of recipientClerkUserIds) {
      const created = await createNotification(ctx, {
        recipientClerkUserId,
        type: "announcement",
        title,
        body,
        priority: "normal",
        actionType: action.actionType,
        actionReference: action.actionReference,
        action: action.action,
        imageUrl: args.imageUrl,
        imageStorageId: args.imageStorageId,
        sourceType: "announcement",
        sourceReference: String(announcementId),
        dedupeKey: `announcement:${announcementId}`,
      });
      if (created.created) inboxCreated += 1;
      if (created.created) notificationIds.push(created.notificationId);
    }
    return {
      announcementId,
      recipientCount: recipientClerkUserIds.length,
      inboxCreated,
      pushQueued: inboxCreated,
      notificationIds,
      pushReadyMemberCount: pushReadyMembers.size,
      activeDeviceCount: activeSubscriptions.length,
      noSubscriptionCount: recipientClerkUserIds.length - pushReadyMembers.size,
    };
  },
});

export const listMine = query({
  args: { paginationOpts: v.optional(paginationOptsValidator) },
  handler: async (ctx, { paginationOpts }) => {
    const owner = await requireInboxOwner(ctx);
    const requested = paginationOpts?.numItems ?? 20;
    const numItems = Math.min(Math.max(Math.floor(requested), 1), 50);
    const now = Date.now();
    const legacyExpiryCutoff = now - NOTIFICATION_RETENTION_MS;
    try {
      const result = await ctx.db
        .query("userNotifications")
        .withIndex("by_recipient_createdAt", (q) => q.eq("recipientClerkUserId", owner.ownerKey))
        .filter((q) =>
          q.or(
            q.gt(q.field("expiresAt"), now),
            q.and(
              q.eq(q.field("expiresAt"), undefined),
              q.gt(q.field("createdAt"), legacyExpiryCutoff),
            ),
          ),
        )
        .order("desc")
        .paginate({ numItems, cursor: paginationOpts?.cursor ?? null });
      return { ...result, page: result.page.map(projectListRow) };
    } catch {
      throw new ConvexError("Cursor Inbox tidak valid.");
    }
  },
});

export const getMine = query({
  args: { notificationId: v.id("userNotifications") },
  handler: async (ctx, { notificationId }) => {
    const owner = await requireInboxOwner(ctx);
    const row = await ctx.db.get(notificationId);
    if (!row || row.recipientClerkUserId !== owner.ownerKey || notificationIsExpired(row)) {
      return null;
    }
    return projectDetail(row);
  },
});

export const getMineDetail = query({
  args: { notificationId: v.id("userNotifications") },
  handler: async (ctx, { notificationId }) => {
    const owner = await requireInboxOwner(ctx);
    const row = await ctx.db.get(notificationId);
    if (!row || row.recipientClerkUserId !== owner.ownerKey) return { state: "not_found" as const };
    if (notificationIsExpired(row)) return { state: "expired" as const };
    return {
      state: "ready" as const,
      notification: projectCanonicalDetail(row, notificationAccessTier(owner.profile)),
    };
  },
});

export const getAdminDetail = query({
  args: {
    adminToken: v.string(),
    notificationId: v.id("userNotifications"),
  },
  handler: async (ctx, { adminToken, notificationId }) => {
    const owner = await resolveAdminNotificationOwner(ctx, adminToken);
    if (!owner) return { state: "not_found" as const };
    const row = await ctx.db.get(notificationId);
    if (
      !row ||
      row.recipientAdminId !== owner.adminId ||
      !canReadAdminNotification(owner, row)
    ) {
      return { state: "not_found" as const };
    }
    if (notificationIsExpired(row)) return { state: "expired" as const };
    return {
      state: "ready" as const,
      notification: projectCanonicalDetail(row, "admin"),
    };
  },
});

export const resolveAttachment = query({
  args: {
    notificationId: v.id("userNotifications"),
    attachmentIndex: v.number(),
  },
  handler: async (ctx, { notificationId, attachmentIndex }) => {
    const owner = await requireInboxOwner(ctx);
    const row = await ctx.db.get(notificationId);
    if (
      !row ||
      row.recipientClerkUserId !== owner.ownerKey ||
      notificationIsExpired(row) ||
      !Number.isInteger(attachmentIndex)
    ) {
      return null;
    }
    const attachment = row.attachments?.[attachmentIndex];
    if (
      !attachment ||
      (attachment.expiresAt !== undefined && attachment.expiresAt <= Date.now()) ||
      (attachment.kind !== "secure_file" && attachment.kind !== "image") ||
      !attachment.storageId
    ) {
      return null;
    }
    const safeMimeTypes = new Set([
      "application/pdf",
      "image/jpeg",
      "image/png",
      "image/webp",
      "text/plain",
    ]);
    if (attachment.mimeType && !safeMimeTypes.has(attachment.mimeType.toLowerCase())) return null;
    const url = await ctx.storage.getUrl(attachment.storageId);
    if (!url) return null;
    return {
      url,
      filename: attachment.filename ?? null,
      mimeType: attachment.mimeType ?? null,
      size: attachment.size ?? null,
    };
  },
});

export const unreadSummary = query({
  args: {},
  handler: async (ctx) => {
    const owner = await requireInboxOwner(ctx);
    const now = Date.now();
    const legacyExpiryCutoff = now - NOTIFICATION_RETENTION_MS;
    const rows = await ctx.db
      .query("userNotifications")
      .withIndex("by_recipient_readAt_createdAt", (q) =>
        q.eq("recipientClerkUserId", owner.ownerKey).eq("readAt", undefined),
      )
      .filter((q) =>
        q.or(
          q.gt(q.field("expiresAt"), now),
          q.and(
            q.eq(q.field("expiresAt"), undefined),
            q.gt(q.field("createdAt"), legacyExpiryCutoff),
          ),
        ),
      )
      .order("desc")
      .take(100);
    return { count: rows.length, capped: rows.length === 100 };
  },
});

export const markRead = mutation({
  args: { notificationId: v.id("userNotifications") },
  handler: async (ctx, { notificationId }) => {
    const owner = await requireInboxOwner(ctx);
    const row = await ctx.db.get(notificationId);
    if (!row || row.recipientClerkUserId !== owner.ownerKey || notificationIsExpired(row)) {
      return null;
    }
    if (row.readAt !== undefined) return { readAt: row.readAt };
    const readAt = Date.now();
    await ctx.db.patch(notificationId, { readAt });
    return { readAt };
  },
});

export const _internalListEligibleRecipients = internalQuery({
  args: {},
  handler: async (ctx) => {
    const profiles = await ctx.db.query("profiles").collect();
    const owners = await Promise.all(
      profiles
        .filter((profile) => isEligibleMemberProfile(profile))
        .map((profile) => resolveCanonicalNotificationOwner(ctx, profile)),
    );
    return owners.flatMap((owner) => (owner ? [owner.ownerKey] : []));
  },
});

export const _internalGetForDelivery = internalQuery({
  args: { notificationId: v.id("userNotifications") },
  handler: async (ctx, { notificationId }) => {
    const row = await ctx.db.get(notificationId);
    if (!row || notificationIsExpired(row)) return null;
    const owner = await resolveCanonicalNotificationOwner(ctx, row.recipientClerkUserId);
    if (!owner || !canReceiveNotification(owner.profile, row.type)) return null;
    return {
      notificationId: row._id,
      recipientClerkUserId: row.recipientClerkUserId,
      type: row.type,
      title: row.title,
      body: row.body,
      imageUrl: row.imageUrl,
    };
  },
});

async function expiredCleanupCandidates(ctx: MutationCtx, now: number) {
  const explicitExpired = await ctx.db
    .query("userNotifications")
    .withIndex("by_expiresAt", (q) => q.gt("expiresAt", 0).lt("expiresAt", now))
    .take(CLEANUP_NOTIFICATION_BATCH_SIZE);
  if (explicitExpired.length >= CLEANUP_NOTIFICATION_BATCH_SIZE) return explicitExpired;
  const legacyExpired = await ctx.db
    .query("userNotifications")
    .withIndex("by_createdAt", (q) => q.lt("createdAt", now - NOTIFICATION_RETENTION_MS))
    .filter((q) => q.eq(q.field("expiresAt"), undefined))
    .take(CLEANUP_NOTIFICATION_BATCH_SIZE - explicitExpired.length);
  return explicitExpired.concat(legacyExpired);
}

async function hasExpiredNotifications(ctx: MutationCtx, now: number) {
  const [explicitExpired, legacyExpired] = await Promise.all([
    ctx.db
      .query("userNotifications")
      .withIndex("by_expiresAt", (q) => q.gt("expiresAt", 0).lt("expiresAt", now))
      .take(1),
    ctx.db
      .query("userNotifications")
      .withIndex("by_createdAt", (q) => q.lt("createdAt", now - NOTIFICATION_RETENTION_MS))
      .filter((q) => q.eq(q.field("expiresAt"), undefined))
      .take(1),
  ]);
  return explicitExpired.length > 0 || legacyExpired.length > 0;
}

export const _internalPurgeExpired = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const candidates = await expiredCleanupCandidates(ctx, now);
    let deletedNotifications = 0;
    let deletedDeliveries = 0;
    let clearedCampaignRecipients = 0;

    for (const notification of candidates) {
      if (!notificationIsExpired(notification, now)) continue;
      const deliveries = await ctx.db
        .query("notificationDeliveries")
        .withIndex("by_notification", (q) => q.eq("notificationId", notification._id))
        .take(CLEANUP_DELIVERY_BATCH_SIZE);
      for (const delivery of deliveries) {
        await ctx.db.delete(delivery._id);
        deletedDeliveries += 1;
      }
      if (deliveries.length === CLEANUP_DELIVERY_BATCH_SIZE) continue;

      const recipients = await ctx.db
        .query("notificationCampaignRecipients")
        .withIndex("by_notificationId", (q) => q.eq("notificationId", notification._id))
        .take(CLEANUP_DELIVERY_BATCH_SIZE);
      if (recipients.length === CLEANUP_DELIVERY_BATCH_SIZE) continue;
      for (const recipient of recipients) {
        await ctx.db.patch(recipient._id, {
          notificationId: undefined,
          pushStatus: notification.pushDeliveryStatus,
        });
        clearedCampaignRecipients += 1;
      }
      await ctx.db.delete(notification._id);
      deletedNotifications += 1;
    }

    const scheduledNextBatch = await hasExpiredNotifications(ctx, now);
    if (scheduledNextBatch) {
      await ctx.scheduler.runAfter(0, internal.notifications._internalPurgeExpired, {});
    }
    return {
      deletedNotifications,
      deletedDeliveries,
      clearedCampaignRecipients,
      scheduledNextBatch,
    };
  },
});

export const _internalGetSubscriptionsForRecipient = internalQuery({
  args: { recipientClerkUserId: v.string() },
  handler: async (ctx, { recipientClerkUserId }) => {
    const owner = await resolveCanonicalNotificationOwner(ctx, recipientClerkUserId);
    if (!owner) return [];
    const rows = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", owner.ownerKey))
      .collect();
    return rows
      .filter((row) => row.isActive !== false)
      .map((row) => ({
        subscriptionId: row._id,
        endpoint: row.endpoint,
        p256dh: row.p256dh,
        auth: row.auth,
        vapidKeyVersion: row.vapidKeyVersion,
      }));
  },
});

const retryableFailures = new Set([
  "network_provider",
  "unknown_retryable",
  "temporarily_failed",
  "rate_limited",
  "server_error",
]);

export const _internalBeginDelivery = internalMutation({
  args: {
    notificationId: v.id("userNotifications"),
    subscriptionId: v.id("pushSubscriptions"),
  },
  handler: async (ctx, { notificationId, subscriptionId }) => {
    const [notification, subscription] = await Promise.all([
      ctx.db.get(notificationId),
      ctx.db.get(subscriptionId),
    ]);
    if (!notification || !subscription || subscription.isActive === false) {
      return { shouldSend: false as const, attemptCount: 0 };
    }
    const existing = await ctx.db
      .query("notificationDeliveries")
      .withIndex("by_notification_subscription", (q) =>
        q.eq("notificationId", notificationId).eq("subscriptionId", subscriptionId),
      )
      .first();
    if (existing) {
      const canRetry =
        existing.status === "failed" &&
        existing.attemptCount < 3 &&
        (existing.nextRetryAt ?? 0) <= Date.now() &&
        retryableFailures.has(existing.failureCategory ?? "");
      if (!canRetry) {
        return { shouldSend: false as const, attemptCount: existing.attemptCount };
      }
      const attemptCount = existing.attemptCount + 1;
      await ctx.db.patch(existing._id, {
        status: "queued",
        attemptCount,
        lastAttemptAt: Date.now(),
        failureCategory: undefined,
        failureCode: undefined,
        nextRetryAt: undefined,
      });
      return { shouldSend: true as const, attemptCount };
    }
    const announcementId =
      notification.sourceType === "announcement" && notification.sourceReference
        ? (ctx.db.normalizeId("pushAnnouncements", notification.sourceReference) ?? undefined)
        : undefined;
    await ctx.db.insert("notificationDeliveries", {
      notificationId,
      subscriptionId,
      announcementId,
      channel: "push",
      status: "queued",
      attemptCount: 1,
      createdAt: Date.now(),
      lastAttemptAt: Date.now(),
    });
    return { shouldSend: true as const, attemptCount: 1 };
  },
});

export const _internalCompleteDelivery = internalMutation({
  args: {
    notificationId: v.id("userNotifications"),
    subscriptionId: v.id("pushSubscriptions"),
    status: v.union(
      v.literal("sent"),
      v.literal("failed"),
      v.literal("subscription_expired"),
      v.literal("skipped"),
    ),
    failureCategory: v.optional(failureCategory),
    failureCode: v.optional(v.string()),
    nextRetryAt: v.optional(v.number()),
  },
  handler: async (
    ctx,
    { notificationId, subscriptionId, status, failureCategory, failureCode, nextRetryAt },
  ) => {
    const row = await ctx.db
      .query("notificationDeliveries")
      .withIndex("by_notification_subscription", (q) =>
        q.eq("notificationId", notificationId).eq("subscriptionId", subscriptionId),
      )
      .first();
    if (!row || row.status !== "queued") return null;
    const now = Date.now();
    await ctx.db.patch(row._id, {
      status,
      failureCategory,
      failureCode,
      nextRetryAt,
      sentAt: status === "sent" ? now : undefined,
      failedAt: status === "failed" || status === "subscription_expired" ? now : undefined,
    });
    return null;
  },
});

export const _internalRefreshDispatchSummary = internalMutation({
  args: {
    notificationId: v.id("userNotifications"),
    noSubscription: v.optional(v.boolean()),
  },
  handler: async (ctx, { notificationId, noSubscription }) => {
    const notification = await ctx.db.get(notificationId);
    if (!notification) return null;
    if (noSubscription) {
      await ctx.db.patch(notificationId, {
        pushDeliveryStatus: "no_subscription",
        pushSubscriptionsFound: 0,
        pushSentCount: 0,
        pushFailedCount: 0,
        pushLastAttemptAt: Date.now(),
      });
      return null;
    }
    const rows = await ctx.db
      .query("notificationDeliveries")
      .withIndex("by_notification", (q) => q.eq("notificationId", notificationId))
      .collect();
    const sent = rows.filter((row) => row.status === "sent").length;
    const failed = rows.filter(
      (row) => row.status === "failed" || row.status === "subscription_expired",
    ).length;
    const pushDeliveryStatus =
      rows.length === 0 ||
      rows.some((row) => row.status === "queued" || (row.nextRetryAt ?? 0) > Date.now())
        ? ("queued" as const)
        : sent === rows.length
          ? ("sent" as const)
          : failed === rows.length
            ? ("failed" as const)
            : ("partial_failure" as const);
    await ctx.db.patch(notificationId, {
      pushDeliveryStatus,
      pushSubscriptionsFound: rows.length,
      pushSentCount: sent,
      pushFailedCount: failed,
      pushLastAttemptAt: Date.now(),
    });
    return null;
  },
});

export type NotificationId = Id<"userNotifications">;
