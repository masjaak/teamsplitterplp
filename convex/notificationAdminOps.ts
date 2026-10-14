import { ConvexError } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { requireAdmin } from "./admin_auth";
import { normalizeAnnouncementRoute } from "../src/lib/internal-announcement-route";
import { resolveApplicationOrigin } from "./lib/runtimeEnvironment";
import { parseNotificationAction } from "../src/lib/notification-center";
import {
  createNotification,
  notificationExpiryAt,
  notificationIsExpired,
  optionalReference,
  projectListRow,
  requiredText,
  safeReference,
  validateCanonicalAction,
  type CreateNotificationInput,
} from "./notificationModel";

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
  const admins = (await ctx.db.query("admins").collect()).filter((admin) =>
    eligibleAdminIds.has(String(admin._id)),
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

export async function reconcileAdminOperationalNotifications(ctx: MutationCtx) {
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
}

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

export function resolveAnnouncementAction(link: string | undefined): {
  link?: string;
  actionType: CreateNotificationInput["actionType"];
  actionReference?: string;
  action?: CreateNotificationInput["action"];
} {
  const clean = link?.trim();
  if (!clean) return { actionType: "open_inbox" };
  const normalized = normalizeAnnouncementRoute(clean, resolveApplicationOrigin());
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

export async function createAuthorizedAdminTest(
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

type AdminNotificationOwner = {
  adminId: Id<"admins">;
  role: string;
  permissions: string[];
};

export async function resolveAdminNotificationOwner(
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

export function canReadAdminNotification(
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

export function projectAdminListRow(row: Doc<"userNotifications">) {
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

export async function listAdminUnreadPreview(ctx: QueryCtx, adminToken: string) {
  const owner = await resolveAdminNotificationOwner(ctx, adminToken);
  if (!owner) return [];
  const now = Date.now();
  const rows = await ctx.db
    .query("userNotifications")
    .withIndex("by_recipientAdminId_readAt_createdAt", (q) =>
      q.eq("recipientAdminId", owner.adminId).eq("readAt", undefined),
    )
    .order("desc")
    .take(200);
  return rows
    .filter(
      (row) =>
        !notificationIsExpired(row, now) &&
        row.resolvedAt === undefined &&
        canReadAdminNotification(owner, row),
    )
    .slice(0, 8)
    .map((row) => {
      const projected = projectAdminListRow(row);
      return {
        notificationId: row._id,
        title: row.title,
        bodyPreview: projected.bodyPreview,
        readAt: row.readAt ?? null,
        resolvedAt: row.resolvedAt ?? null,
        action: projected.action,
      };
    });
}
