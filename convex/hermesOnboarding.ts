import { ConvexError, v } from "convex/values";
import { action, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { constantTimeEqual } from "./hermesOps";
import { applyMemberVerificationAction } from "./lib/profileVerificationActions";
import { CANONICAL_NGOBROL_GROUP_ID, classifyMemberVerificationRow, hasCompleteVerificationSubmission } from "./lib/profileMembershipPolicy";
import { isPrivilegedClerkUser } from "./lib/profileMemberWorkflow";
import { isEligibleMaritalStatus } from "../src/lib/onboarding-eligibility";
import { requireHermesBridgeEnabled } from "./lib/runtimeEnvironment";
import { HYGIENE_STATES, hygieneCaseValidator } from "./lib/hermesHygieneContract";

declare const process: { env: Record<string, string | undefined> };

const AGENT_ID = "plp-hermes";
const AUTH_ERROR = "Hermes onboarding ditolak.";
const MAX_SCAN = 5_000;
const MAX_SHORT = 160;

export type HermesMemberDecision =
  | "eligible"
  | "not_eligible"
  | "unknown"
  | "manual_review"
  | "rejected"
  | "suspended"
  | "duplicate_block";

function clean(value: unknown, fallback = "") {
  return String(value ?? fallback)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function short(value: string | undefined, field: string) {
  const result = clean(value);
  if (!result || result.length > MAX_SHORT) throw new ConvexError(`${field} tidak valid.`);
  return result;
}

/** Canonical PLP phone identity: 0812..., 62812..., and +62812... -> 62812.... */
export function normalizePlpPhone(value: unknown): string | null {
  const input = String(value ?? "").trim();
  if (!/^(?:\+|\(\+)?[\d\s()./-]+$/.test(input)) return null;
  let digits = input.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  if (!/^62\d{8,13}$/.test(digits)) return null;
  return digits;
}

function maskPhone(phone: string) {
  return `••••${phone.slice(-4)}`;
}

function eligibilityFor(row: {
  maritalStatus?: string;
  eligibilityAttestedAt?: number;
}): HermesMemberDecision {
  if (row.maritalStatus === "never_married") return "not_eligible";
  if (isEligibleMaritalStatus(row.maritalStatus) && (row.eligibilityAttestedAt ?? 0) > 0) {
    return "eligible";
  }
  return "unknown";
}

function accountDecision(row: {
  memberStatus?: string;
  moderationStatus?: string;
  membershipDeactivatedAt?: number;
  displayName?: string;
  whatsappName?: string;
  ingameNickname?: string;
  mobileLegendId?: string;
  mainRole?: string;
  currentRank?: string;
  province?: string;
  cityOrRegency?: string;
  reasonToJoin?: string;
  cultureConsent?: boolean;
  submittedAt?: number;
  maritalStatus?: string;
  eligibilityAttestedAt?: number;
}): HermesMemberDecision {
  if (row.membershipDeactivatedAt) return "suspended";
  if (row.memberStatus === "rejected") return "rejected";
  if (row.memberStatus === "banned" || row.moderationStatus === "blocked") return "suspended";
  if (row.moderationStatus === "security_review") return "manual_review";
  const eligibility = eligibilityFor(row);
  if (eligibility === "not_eligible") return eligibility;
  if (row.memberStatus !== "pending_review" && row.memberStatus !== "needs_review" && row.memberStatus !== "verified_member") {
    return "manual_review";
  }
  if (!hasCompleteVerificationSubmission(row)) return "manual_review";
  return eligibility;
}

function memberProjection(row: any, phoneNormalized: string) {
  const classification = classifyMemberVerificationRow(row);
  return {
    profileId: String(row._id),
    displayName: clean(row.displayName || row.whatsappName, "Member").slice(0, 100),
    phoneNormalized,
    mlbbId: row.mlbbId ?? row.mobileLegendId ?? null,
    mlbbServer: row.mlbbServerId ?? row.mlbbServer ?? null,
    memberStatus: row.memberStatus ?? null,
    bucket: classification.bucket,
    moderationStatus: row.moderationStatus ?? null,
    maritalStatus: row.maritalStatus ?? null,
    eligibilityAttestedAt: row.eligibilityAttestedAt ?? null,
    eligibility: eligibilityFor(row),
    accountDecision: accountDecision(row),
    complete: hasCompleteVerificationSubmission(row),
    alreadyJoined: row.alreadyJoinedCommunityGroup === "yes",
    reconciliationState: row.whatsappReconciliationState ?? "WAITING_WHATSAPP_RECONCILIATION",
  };
}

async function findMembers(ctx: any, phoneNormalized: string) {
  // ponytail: bounded scan; add a canonical-phone index if profiles exceed 5k.
  const rows = await ctx.db.query("profiles").take(MAX_SCAN);
  return rows.filter((row: any) => normalizePlpPhone(row.whatsappName) === phoneNormalized);
}

export const _lookupMember = internalQuery({
  args: { phoneNormalized: v.string() },
  handler: async (ctx, args) => {
    const rows = await findMembers(ctx, args.phoneNormalized);
    if (rows.length === 0) {
      return { found: false, phoneNormalized: args.phoneNormalized };
    }
    if (rows.length !== 1) {
      return {
        found: true,
        duplicate: true,
        phoneNormalized: args.phoneNormalized,
        member: memberProjection(rows[0], args.phoneNormalized),
      };
    }
    return {
      found: true,
      duplicate: false,
      phoneNormalized: args.phoneNormalized,
      member: memberProjection(rows[0], args.phoneNormalized),
    };
  },
});

export const lookupMember = action({
  args: { secret: v.string(), phone: v.string() },
  handler: async (ctx, args): Promise<unknown> => {
    assertSecret(args.secret);
    const phoneNormalized = normalizePlpPhone(args.phone);
    if (!phoneNormalized) return { found: false, invalidPhone: true };
    return await ctx.runQuery(internal.hermesOnboarding._lookupMember, { phoneNormalized });
  },
});

export const _listInvitationCandidates = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("profiles").take(MAX_SCAN);
    const privilegedClerkUserIds = new Set(
      (
        await ctx.db
          .query("adminAccess")
          .withIndex("by_status", (q) => q.eq("status", "active"))
          .collect()
      )
        .filter((row) => row.role === "admin" || row.role === "superadmin")
        .map((row) => row.clerkUserId)
        .filter(Boolean),
    );
    const entries = rows
      .filter((row: any) => !privilegedClerkUserIds.has(row.clerkUserId))
      .map((row: any) => {
        const phoneNormalized = normalizePlpPhone(row.whatsappName);
        return phoneNormalized ? { row, phoneNormalized } : null;
      })
      .filter((entry): entry is { row: any; phoneNormalized: string } => Boolean(entry));
    const phoneCounts = new Map<string, number>();
    for (const entry of entries) {
      phoneCounts.set(entry.phoneNormalized, (phoneCounts.get(entry.phoneNormalized) ?? 0) + 1);
    }
    return entries
      .map(({ row, phoneNormalized }) => {
        const member = memberProjection(row, phoneNormalized);
        return {
          member:
            phoneCounts.get(phoneNormalized)! > 1
              ? { ...member, accountDecision: "duplicate_block" as const }
              : member,
          reconciliationState: row.whatsappReconciliationState,
        };
      })
      .filter(
        ({ member, reconciliationState }) =>
          member.memberStatus === "pending_review" ||
          member.memberStatus === "needs_review" ||
          (member.memberStatus === "verified_member" &&
            (member.alreadyJoined === false ||
              reconciliationState === "WAITING_WHATSAPP_RECONCILIATION")),
      )
      .map(({ member }) => member);
  },
});

export const listInvitationCandidates = action({
  args: { secret: v.string() },
  handler: async (ctx, args): Promise<unknown> => {
    assertSecret(args.secret);
    return await ctx.runQuery(internal.hermesOnboarding._listInvitationCandidates, {});
  },
});

export const _inspectWhatsAppData = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("profiles").take(MAX_SCAN + 1);
    if (rows.length > MAX_SCAN) {
      return { complete: false, recordsInspected: MAX_SCAN, members: [] };
    }
    const admins = await ctx.db.query("adminAccess").withIndex("by_status", (q) => q.eq("status", "active")).collect();
    const privileged = new Set(admins.filter((admin) => admin.role === "admin" || admin.role === "superadmin").map((admin) => admin.clerkUserId));
    const members = rows.flatMap((row) => {
      const phone = normalizePlpPhone(row.whatsappName);
      if (!phone || privileged.has(row.clerkUserId)) return [];
      return [{ ...memberProjection(row, phone), mlbbNickname: row.ingameNickname }];
    });
    return { complete: true, recordsInspected: rows.length, members };
  },
});

export const inspectWhatsAppData = action({
  args: { secret: v.string() },
  handler: async (ctx, args): Promise<unknown> => {
    requireHermesBridgeEnabled();
    assertSecret(args.secret);
    if (process.env.PLP_HERMES_INVENTORY_ENABLED !== "true") {
      throw new ConvexError("Hermes identity inventory is disabled.");
    }
    return await ctx.runQuery(internal.hermesOnboarding._inspectWhatsAppData, {});
  },
});

export const consolidateDeterministicDuplicates = action({
  args: { secret: v.string(), dryRun: v.boolean(), limit: v.number() },
  handler: async (_ctx, args) => {
    requireHermesBridgeEnabled();
    assertSecret(args.secret);
    return { skipped: true, reason: "automatic_duplicate_deletion_disabled", newerRecordsDeleted: 0, conflicts: 0 };
  },
});

function assertHygieneGroup(secret: string, groupId: string) {
  requireHermesBridgeEnabled();
  assertSecret(secret);
  if (process.env.PLP_HERMES_INVENTORY_ENABLED !== "true" || !/^\d{10,25}@g\.us$/.test(groupId)
    || ![process.env.PLP_HERMES_NGOBROL_JID, process.env.PLP_HERMES_KOMUN_JID].includes(groupId)) {
    throw new ConvexError("Hermes group reconciliation is disabled or unverified.");
  }
}

export const syncMembershipHygieneCases = action({
  args: { secret: v.string(), groupId: v.string(), cases: v.array(hygieneCaseValidator) },
  handler: async (ctx, args): Promise<unknown> => {
    assertHygieneGroup(args.secret, args.groupId);
    if (args.cases.length > 50 || args.cases.some((item) =>
      item.normalizedPhone !== normalizePlpPhone(item.normalizedPhone)
      || !HYGIENE_STATES.has(item.state)
      || !Number.isFinite(item.updatedAt) || item.updatedAt <= 0 || item.updatedAt > Date.now() + 300_000
      || JSON.stringify(item).length > 2_000
    )) throw new ConvexError("Invalid hygiene case batch.");
    return await ctx.runMutation(internal.hermesHygiene.syncCases, { groupId: args.groupId, cases: args.cases });
  },
});

export const listMembershipHygieneCases = action({
  args: { secret: v.string(), groupId: v.string() },
  handler: async (ctx, args): Promise<unknown> => {
    assertHygieneGroup(args.secret, args.groupId);
    return await ctx.runQuery(internal.hermesHygiene.listCases, { groupId: args.groupId });
  },
});

function joinDecision(result: any) {
  if (!result.found) return { decision: "unknown_phone", reason: "Nomor tidak ditemukan." };
  if (result.duplicate) return { decision: "duplicate_block", reason: "Nomor cocok ke lebih dari satu profil." };
  const member = result.member;
  if (member.alreadyJoined) return { decision: "already_joined", member };
  if (member.accountDecision !== "eligible") {
    return { decision: member.accountDecision, reason: "Validasi member belum aman untuk auto-approve.", member };
  }
  return { decision: "approve", member };
}

export const evaluateJoinRequest = action({
  args: { secret: v.string(), phone: v.string() },
  handler: async (ctx, args): Promise<unknown> => {
    assertSecret(args.secret);
    const phoneNormalized = normalizePlpPhone(args.phone);
    if (!phoneNormalized) return { decision: "unknown_phone", reason: "Nomor tidak valid." };
    const result = await ctx.runQuery(internal.hermesOnboarding._lookupMember, { phoneNormalized });
    return { ...joinDecision(result), phoneNormalized };
  },
});

const eligibilityDecision = v.union(
  v.literal("eligible"),
  v.literal("not_eligible"),
  v.literal("manual_review"),
);

export const _recordEligibility = internalMutation({
  args: {
    phoneNormalized: v.string(),
    decision: eligibilityDecision,
    idempotencyKey: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("hermesEventLog")
      .withIndex("by_agentId_dedupeKey", (q) =>
        q.eq("agentId", AGENT_ID).eq("dedupeKey", args.idempotencyKey),
      )
      .first();
    if (existing) return { ok: true, duplicate: true, decision: args.decision };

    const rows = await findMembers(ctx, args.phoneNormalized);
    if (rows.length !== 1) return { ok: false, decision: "manual_review", reason: "Profil tidak unik." };
    const row = rows[0] as any;
    const currentEligibility = eligibilityFor(row);
    if (args.decision === "not_eligible" && currentEligibility === "eligible") {
      await writeAudit(ctx, {
        dedupeKey: args.idempotencyKey,
        eventType: "member.eligibility_manual_review",
        memberId: String(row._id),
        phoneMasked: maskPhone(args.phoneNormalized),
        decision: "manual_review",
        reason: "Jawaban baru bertentangan dengan data eligibility website.",
      });
      return { ok: false, decision: "manual_review", reason: "Data bertentangan." };
    }

    const now = Date.now();
    if (args.decision === "eligible" || args.decision === "not_eligible") {
      await ctx.db.patch(row._id, {
        maritalStatus: args.decision === "eligible" ? "married" : "never_married",
        eligibilityAttestedAt: now,
        updatedAt: now,
      });
    }
    await writeAudit(ctx, {
      dedupeKey: args.idempotencyKey,
      eventType:
        args.decision === "eligible"
          ? "member.eligibility_passed"
          : args.decision === "not_eligible"
            ? "member.eligibility_failed"
            : "member.eligibility_manual_review",
      memberId: String(row._id),
      phoneMasked: maskPhone(args.phoneNormalized),
      decision: args.decision,
      reason: "Eligibility diproses oleh PakLoginPakIntern.",
    });
    return { ok: true, decision: args.decision, profileId: String(row._id) };
  },
});

export const recordEligibility = action({
  args: {
    secret: v.string(),
    phone: v.string(),
    decision: eligibilityDecision,
    idempotencyKey: v.string(),
  },
  handler: async (ctx, args): Promise<unknown> => {
    assertSecret(args.secret);
    const phoneNormalized = normalizePlpPhone(args.phone);
    if (!phoneNormalized) return { ok: false, decision: "manual_review", reason: "Nomor tidak valid." };
    return await ctx.runMutation(internal.hermesOnboarding._recordEligibility, {
      phoneNormalized,
      decision: args.decision,
      idempotencyKey: short(args.idempotencyKey, "idempotencyKey"),
    });
  },
});

async function validateSyncMember(ctx: any, phoneNormalized: string) {
  const rows = await findMembers(ctx, phoneNormalized);
  if (rows.length !== 1) return { result: rows.length === 0 ? "unknown_phone" : "duplicate_block" };
  const row = rows[0] as any;
  if (await isPrivilegedClerkUser(ctx, row.clerkUserId)) {
    return { result: "privileged_excluded" };
  }
  const result = memberProjection(row, phoneNormalized);
  if (result.accountDecision !== "eligible") {
    // A verified profile may have no current eligibility attestation. It is
    // still safe to record confirmed group presence, but never enough for a
    // new join approval.
    if (result.memberStatus === "verified_member" && result.complete && result.accountDecision === "unknown") {
      return { result: "verified_member", row, member: result };
    }
    return { result: result.accountDecision, row, member: result };
  }
  if (result.alreadyJoined) return { result: "already_joined", row, member: result };
  return { result: "approve", row, member: result };
}

export const _syncApproved = internalMutation({
  args: {
    phoneNormalized: v.string(),
    groupId: v.string(),
    idempotencyKey: v.string(),
  },
  handler: async (ctx, args) => {
    // Website state cannot prove that WhatsApp admission succeeded. The
    // bridge must call syncJoined only after it observes actual membership.
    return { ok: false, decision: "awaiting_group_membership" };
  },
});

export const syncApproved = action({
  args: { secret: v.string(), phone: v.string(), groupId: v.string(), idempotencyKey: v.string() },
  handler: async (ctx, args): Promise<unknown> => {
    assertSecret(args.secret);
    const phoneNormalized = normalizePlpPhone(args.phone);
    if (!phoneNormalized) return { ok: false, decision: "unknown_phone" };
    return await ctx.runMutation(internal.hermesOnboarding._syncApproved, {
      phoneNormalized,
      groupId: args.groupId,
      idempotencyKey: short(args.idempotencyKey, "idempotencyKey"),
    });
  },
});

export const _syncJoined = internalMutation({
  args: {
    phoneNormalized: v.string(),
    groupId: v.string(),
    idempotencyKey: v.string(),
  },
  handler: async (ctx, args) => {
    if (args.groupId !== CANONICAL_NGOBROL_GROUP_ID) return { ok: false, decision: "unverified_group" };
    const checked = await validateSyncMember(ctx, args.phoneNormalized);
    if (checked.result === "unknown_phone" || checked.result === "duplicate_block") {
      return { ok: false, decision: checked.result };
    }
    const confirmedPresenceWithUnknownEligibility =
      checked.result === "unknown" &&
      checked.member?.complete === true &&
      ["pending_review", "needs_review"].includes(checked.row?.memberStatus);
    if (!["approve", "already_joined", "verified_member"].includes(checked.result) && !confirmedPresenceWithUnknownEligibility) {
      return { ok: false, decision: checked.result };
    }
    const row = checked.row as any;
    const now = Date.now();
    await ctx.db.patch(row._id, {
      whatsappReconciliationState: "VERIFIED",
      whatsappReconciliationLastCheckedAt: now,
      whatsappReconciliationReason: "Actual participant membership observed by Hermes.",
      whatsappMembershipProofAt: now,
      whatsappMembershipProofSource: "hermes_group_presence",
      whatsappMembershipProofGroupId: args.groupId,
    });
    if ((row.memberStatus === "pending_review" || row.memberStatus === "needs_review") && checked.result !== "unknown") {
      await applyMemberVerificationAction(ctx, { profileId: row._id }, "verified_member", {
        label: "PakLoginPakIntern",
      });
    }
    if (row.alreadyJoinedCommunityGroup !== "yes") {
      await ctx.db.patch(row._id, { alreadyJoinedCommunityGroup: "yes", updatedAt: Date.now() });
    }
    await writeAudit(ctx, {
      dedupeKey: args.idempotencyKey,
      eventType: "member.join_confirmed",
      memberId: String(row._id),
      phoneMasked: maskPhone(args.phoneNormalized),
      decision: "joined",
      reason: "Participant join event terkonfirmasi.",
      metadata: { groupId: short(args.groupId, "groupId") },
    });
    return {
      ok: true,
      alreadyJoined: checked.result === "already_joined",
      profileId: String(row._id),
      displayName: clean(row.displayName || row.whatsappName, "Member").slice(0, 100),
      mlbbId: row.mlbbId ?? row.mobileLegendId ?? null,
      mlbbServer: row.mlbbServerId ?? row.mlbbServer ?? null,
    };
  },
});

export const syncJoined = action({
  args: { secret: v.string(), phone: v.string(), groupId: v.string(), idempotencyKey: v.string() },
  handler: async (ctx, args): Promise<unknown> => {
    assertSecret(args.secret);
    if (args.groupId !== CANONICAL_NGOBROL_GROUP_ID) return { ok: false, decision: "unverified_group" };
    const phoneNormalized = normalizePlpPhone(args.phone);
    if (!phoneNormalized) return { ok: false, decision: "unknown_phone" };
    return await ctx.runMutation(internal.hermesOnboarding._syncJoined, {
      phoneNormalized,
      groupId: args.groupId,
      idempotencyKey: short(args.idempotencyKey, "idempotencyKey"),
    });
  },
});

export const _syncNeedsReview = internalMutation({
  args: {
    phoneNormalized: v.string(),
    groupId: v.string(),
    idempotencyKey: v.string(),
  },
  handler: async (ctx, args) => {
    const rows = await findMembers(ctx, args.phoneNormalized);
    if (rows.length === 0) return { ok: false, decision: "unknown_phone" };
    if (rows.length !== 1) return { ok: false, decision: "duplicate_block" };
    const row = rows[0] as any;
    if (await isPrivilegedClerkUser(ctx, row.clerkUserId)) {
      return { ok: false, decision: "privileged_excluded" };
    }
    const now = Date.now();
    if (
      row.memberStatus === "rejected" ||
      row.memberStatus === "banned" ||
      row.moderationStatus === "blocked" ||
      row.moderationStatus === "security_review"
    ) {
      await ctx.db.patch(row._id, {
        whatsappReconciliationState: "ABSENT",
        whatsappReconciliationLastCheckedAt: now,
        whatsappReconciliationReason: "Hermes membuktikan member tidak berada di grup WhatsApp.",
      });
      return { ok: false, decision: "manual_review" };
    }
    if (row.memberStatus !== "pending_review") {
      await ctx.db.patch(row._id, {
        whatsappReconciliationState: "ABSENT",
        whatsappReconciliationLastCheckedAt: now,
        whatsappReconciliationReason: "Hermes membuktikan member tidak berada di grup WhatsApp.",
      });
      return { ok: true, alreadyNeedsReview: row.memberStatus === "needs_review", profileId: String(row._id), memberStatus: row.memberStatus };
    }
    await applyMemberVerificationAction(ctx, { profileId: row._id }, "needs_review", {
      label: "PakLoginPakIntern reconciliation",
    });
    await ctx.db.patch(row._id, {
      whatsappReconciliationState: "ABSENT",
      whatsappReconciliationLastCheckedAt: now,
      whatsappReconciliationReason: "Hermes membuktikan member tidak berada di grup WhatsApp.",
    });
    await writeAudit(ctx, {
      dedupeKey: args.idempotencyKey,
      eventType: "member.reconciliation_needs_review",
      memberId: String(row._id),
      phoneMasked: maskPhone(args.phoneNormalized),
      decision: "needs_review",
      reason: "Member belum terdeteksi berada di grup WhatsApp.",
      metadata: { groupId: short(args.groupId, "groupId") },
    });
    return { ok: true, profileId: String(row._id), memberStatus: "needs_review" };
  },
});

export const syncNeedsReview = action({
  args: { secret: v.string(), phone: v.string(), groupId: v.string(), idempotencyKey: v.string() },
  handler: async (ctx, args): Promise<unknown> => {
    assertSecret(args.secret);
    const phoneNormalized = normalizePlpPhone(args.phone);
    if (!phoneNormalized) return { ok: false, decision: "unknown_phone" };
    return await ctx.runMutation(internal.hermesOnboarding._syncNeedsReview, {
      phoneNormalized,
      groupId: args.groupId,
      idempotencyKey: short(args.idempotencyKey, "idempotencyKey"),
    });
  },
});

async function writeAudit(ctx: any, input: {
  dedupeKey: string;
  eventType: string;
  memberId?: string;
  phoneMasked?: string;
  decision: string;
  reason: string;
  metadata?: Record<string, unknown>;
}) {
  const existing = await ctx.db
    .query("hermesEventLog")
    .withIndex("by_agentId_dedupeKey", (q: any) =>
      q.eq("agentId", AGENT_ID).eq("dedupeKey", input.dedupeKey),
    )
    .first();
  if (existing) return { created: false, eventId: existing._id };
  const now = Date.now();
  const eventId = await ctx.db.insert("hermesEventLog", {
    agentId: AGENT_ID,
    eventType: short(input.eventType, "eventType"),
    category: "onboarding",
    status: input.decision === "approved" || input.decision === "joined" ? "success" : "warning",
    dedupeKey: short(input.dedupeKey, "dedupeKey"),
    targetType: input.memberId ? "profile" : "whatsapp",
    targetReference: input.memberId ?? input.phoneMasked,
    message: short(input.reason, "reason"),
    metadata: input.metadata ? JSON.stringify(input.metadata).slice(0, 2_000) : undefined,
    createdAt: now,
  });
  return { created: true, eventId };
}

export const _recordAudit = internalMutation({
  args: {
    eventType: v.string(),
    dedupeKey: v.string(),
    memberId: v.optional(v.string()),
    phoneMasked: v.optional(v.string()),
    source: v.string(),
    decision: v.string(),
    reason: v.string(),
    success: v.boolean(),
    errorCode: v.optional(v.string()),
    metadata: v.optional(v.string()),
  },
  handler: async (ctx, args) =>
    writeAudit(ctx, {
      dedupeKey: args.dedupeKey,
      eventType: args.eventType,
      memberId: args.memberId,
      phoneMasked: args.phoneMasked,
      decision: args.success ? args.decision : "failed",
      reason: args.errorCode ? `${args.reason} (${args.errorCode})` : args.reason,
      metadata: args.metadata ? { source: args.source, details: args.metadata } : { source: args.source },
    }),
});

export const recordAudit = action({
  args: {
    secret: v.string(),
    eventType: v.string(),
    dedupeKey: v.string(),
    memberId: v.optional(v.string()),
    phoneMasked: v.optional(v.string()),
    source: v.string(),
    decision: v.string(),
    reason: v.string(),
    success: v.boolean(),
    errorCode: v.optional(v.string()),
    metadata: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<unknown> => {
    assertSecret(args.secret);
    return await ctx.runMutation(internal.hermesOnboarding._recordAudit, {
      eventType: short(args.eventType, "eventType"),
      dedupeKey: short(args.dedupeKey, "dedupeKey"),
      memberId: args.memberId ? short(args.memberId, "memberId") : undefined,
      phoneMasked: args.phoneMasked ? short(args.phoneMasked, "phoneMasked") : undefined,
      source: short(args.source, "source"),
      decision: short(args.decision, "decision"),
      reason: short(args.reason, "reason"),
      success: args.success,
      errorCode: args.errorCode ? short(args.errorCode, "errorCode") : undefined,
      metadata: args.metadata?.slice(0, 2_000),
    });
  },
});

function assertSecret(secret: string) {
  const configured = process.env.HERMES_HEARTBEAT_SECRET;
  if (!configured || !constantTimeEqual(secret, configured)) throw new ConvexError(AUTH_ERROR);
}
