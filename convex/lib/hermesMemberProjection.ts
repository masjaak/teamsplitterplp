import {
  classifyMemberVerificationRow,
  hasCompleteVerificationSubmission,
} from "./profileMembershipPolicy";
import { isEligibleMaritalStatus } from "../../src/lib/onboarding-eligibility";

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

export function eligibilityFor(row: { maritalStatus?: string; eligibilityAttestedAt?: number }): HermesMemberDecision {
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
  if (
    row.memberStatus !== "pending_review" &&
    row.memberStatus !== "needs_review" &&
    row.memberStatus !== "verified_member"
  ) {
    return "manual_review";
  }
  if (!hasCompleteVerificationSubmission(row)) return "manual_review";
  return eligibility;
}

export function memberProjection(row: any, phoneNormalized: string) {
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
