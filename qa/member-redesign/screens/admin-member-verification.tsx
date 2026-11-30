import { AdminShell } from "@/components/admin/AdminNav";
import { MemberVerificationAdminSection } from "@/features/admin/member-verification/MemberVerificationAdminSection";
import { fixtures } from "../fixtures/convex-react";
import type { Screen } from "../main";

fixtures["auth:getCurrentAdminAccess"] ??= {
  role: "superadmin",
  status: "active",
  permissions: [],
};
const member = (index: number, overrides: Record<string, unknown> = {}) => ({
  profileId: `fixture-profile-${index}`,
  bucket: "pending_review",
  displayName: `Member contoh ${index} (fixture)`,
  plpUsername: null,
  discordUsername: "discord.fixture",
  whatsappDisplayName: "0812••••0000",
  mlbbNickname: `nick${index}`,
  mlbbIdMasked: "12••••78",
  mlbbServer: null,
  mlbbServerId: "2001",
  mainRole: "Mid",
  currentRank: "Mythic",
  usualPlayTime: "21.00",
  province: "Jawa Barat",
  cityOrRegency: "Bandung",
  district: null,
  alreadyJoinedCommunityGroup: null,
  referralName: null,
  reasonToJoin: "Disamarkan",
  cultureConsent: true,
  communityRulesAcceptedAt: 1,
  notificationConsentAt: 1,
  maritalStatus: null,
  eligibilityAttestedAt: 1,
  hasChildren: null,
  discoverySource: null,
  communityFitFlags: [],
  memberStatus: "pending_review",
  currentMemberStatus: "pending_review",
  moderationStatus: null,
  missingRequiredFields: [],
  approvable: true,
  canApprove: true,
  reasonLabel: "Menunggu review",
  nextAction: "Tinjau profil",
  submittedAt: Date.UTC(2026, 10, 28),
  updatedAt: Date.UTC(2026, 10, 28),
  approvedAt: null,
  rejectedAt: null,
  bannedAt: null,
  needsReviewReason: null,
  rejectedReason: null,
  bannedReason: null,
  ...overrides,
});
fixtures["profiles:getMemberVerificationCounts"] = {
  needsUpdate: 0,
  pendingReview: 2,
  profileUpdates: 0,
  needsReview: 0,
  verified: 12,
  rejected: 1,
  banned: 0,
};
fixtures["profiles:listMemberVerificationProfiles"] = {
  rows: [
    member(1),
    member(2, { canApprove: false, missingRequiredFields: ["cultureConsent"], cultureConsent: false }),
  ],
  nextCursor: null,
  hasMore: false,
  totalMatched: 2,
  scannedCount: 2,
  isDone: true,
  capped: false,
};

function Verification() {
  return (
    <AdminShell currentPath="/admin/member-verification">
      <MemberVerificationAdminSection initialSection="pending" />
    </AdminShell>
  );
}

export const screens: Screen[] = [
  {
    path: "/admin-member-verification",
    component: Verification,
    states: ["verified", "loading", "error"],
    bare: true,
  },
];
