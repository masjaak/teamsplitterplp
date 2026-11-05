import type { QueryCtx } from "./_generated/server";
import { INVITATION_GROUP_ID } from "./lib/hermesInvitationPolicy";

declare const process: { env: Record<string, string | undefined> };

const LIMIT = 2_000;
const NGOBROL_JID = INVITATION_GROUP_ID;

export async function readHermesOperationalLedgerMetrics(ctx: QueryCtx, start30d: number, now: number) {
  const ngobrolJid = process.env.PLP_HERMES_NGOBROL_JID ?? NGOBROL_JID;
  const komunJid = process.env.PLP_HERMES_KOMUN_JID;
  const [invitations, attempts, audits, pending, needs, ngobrol, komun, agent] = await Promise.all([
    ctx.db.query("hermesInvitationOutbox").withIndex("by_createdAt", (q) => q.gte("createdAt", start30d)).order("asc").take(LIMIT + 1),
    ctx.db.query("hermesInvitationAttempts").withIndex("by_startedAt", (q) => q.gte("startedAt", start30d)).order("asc").take(LIMIT + 1),
    ctx.db.query("profileVerificationAuditLogs").withIndex("by_createdAt", (q) => q.gte("createdAt", start30d)).order("asc").take(LIMIT + 1),
    ctx.db.query("profiles").withIndex("by_memberStatus", (q) => q.eq("memberStatus", "pending_review")).take(LIMIT + 1),
    ctx.db.query("profiles").withIndex("by_memberStatus", (q) => q.eq("memberStatus", "needs_review")).take(LIMIT + 1),
    ngobrolJid === NGOBROL_JID ? ctx.db.query("hermesMembershipHygieneCases").withIndex("by_group_phone", (q) => q.eq("groupId", ngobrolJid)).take(201) : Promise.resolve([]),
    komunJid && /^\d{10,25}@g\.us$/.test(komunJid) ? ctx.db.query("hermesMembershipHygieneCases").withIndex("by_group_phone", (q) => q.eq("groupId", komunJid)).take(201) : Promise.resolve([]),
    ctx.db.query("hermesAgents").withIndex("by_agentId", (q) => q.eq("agentId", "plp-hermes")).first(),
  ]);
  const complete = invitations.length <= LIMIT && attempts.length <= LIMIT && audits.length <= LIMIT;
  const invitationById = new Map(invitations.map((row) => [String(row._id), row]));
  const groupCases = (rows: typeof ngobrol, verified: boolean, start: number, end: number) => {
    if (!verified || rows.length > 200) return { available: false as const };
    const recent = rows.filter((row) => row.record.updatedAt >= start && row.record.updatedAt < end);
    return {
      available: true as const,
      casesUpdated: recent.length,
      pendingReview: rows.filter((row) => ["HELD", "ACTION_REQUIRED", "FOLLOWUP_HOLD", "PARTIAL_FAILURE"].includes(row.record.state)).length,
      missingIdentityReview: rows.filter((row) => row.record.state === "HELD" && ["website_identity_missing", "unresolved_lid", "identity_evidence_incomplete"].includes(row.record.reasonCode ?? "")).length,
      removalCandidates: rows.filter((row) => ["NGOBROL_READY_TO_REMOVE", "COMMUNITY_READY_TO_REMOVE"].includes(row.record.state)).length,
      removalsConfirmed: rows.filter((row) => Boolean(row.record.ngobrolRemovedAt || row.record.communityRemovedAt)).length,
      blockedOperations: rows.filter((row) => row.record.state === "HELD").length,
    };
  };
  return (start: number, end: number) => {
    const periodAttempts = attempts.filter((row) => row.startedAt >= start && row.startedAt < end
      && invitationById.get(String(row.invitationId))?.groupId === NGOBROL_JID);
    const periodAudits = audits.filter((row) => row.createdAt >= start && row.createdAt < end && row.action === "member_status_changed");
    const periodMembershipAudits = audits.filter((row) => row.createdAt >= start && row.createdAt < end
      && ["membership_deactivated", "membership_reactivated"].includes(row.action));
    const scan = agent?.opsHealth?.reconciliation as Record<string, unknown> | undefined;
    const scanAt = typeof scan?.lastScanAt === "number" ? scan.lastScanAt : 0;
    const freshScan = ngobrolJid === NGOBROL_JID && scanAt >= now - 24 * 60 * 60 * 1000;
    return {
      whatsappInvitations: {
        available: complete,
        attempted: complete ? periodAttempts.length : null,
        sent: complete ? periodAttempts.filter((row) => ["sent", "delivered"].includes(row.status) && row.messageId).length : null,
        delivered: complete ? periodAttempts.filter((row) => row.status === "delivered" && row.messageId).length : null,
        failed: complete ? periodAttempts.filter((row) => row.status === "failed").length : null,
        unknown: complete ? periodAttempts.filter((row) => row.status === "unknown").length : null,
        pending: complete ? invitations.filter((row) => row.groupId === NGOBROL_JID && ["pending", "processing", "retry"].includes(row.status)).length : null,
      },
      approvals: {
        available: complete,
        membersReviewed: complete ? periodAudits.length : null,
        automatic: complete ? periodAudits.filter((row) => row.afterStatus === "verified_member" && row.actorLabel === "PakLoginPakIntern").length : null,
        manual: complete ? periodAudits.filter((row) => row.afterStatus === "verified_member" && row.actorLabel !== "PakLoginPakIntern").length : null,
      },
      memberManagement: {
        available: complete,
        deactivated: complete ? periodMembershipAudits.filter((row) => row.action === "membership_deactivated").length : null,
        reactivated: complete ? periodMembershipAudits.filter((row) => row.action === "membership_reactivated").length : null,
      },
      memberReview: {
        available: pending.length <= LIMIT && needs.length <= LIMIT,
        pending: pending.length <= LIMIT ? pending.length : null,
        needsReview: needs.length <= LIMIT ? needs.length : null,
      },
      reconciliation: {
        ngobrol: {
          ...groupCases(ngobrol, ngobrolJid === NGOBROL_JID, start, end),
          scanAvailable: freshScan,
          participants: freshScan && typeof scan?.participantsTotal === "number" ? scan.participantsTotal : null,
          held: freshScan && typeof scan?.held === "number" ? scan.held : null,
          errors: freshScan && typeof scan?.errors === "number" ? scan.errors : null,
          removed: freshScan && typeof scan?.removed === "number" ? scan.removed : null,
        },
        komun: groupCases(komun, Boolean(komunJid), start, end),
      },
    };
  };
}
