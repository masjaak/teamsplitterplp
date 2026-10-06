import { type MemberStatus } from "@/lib/member-import";

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------

export type AdminTab = "data" | "imports" | "duplicates" | "claims" | "audit";

// ---------------------------------------------------------------------------
// Member database table (search / filter / detail drawer)
// ---------------------------------------------------------------------------

export type MemberRowDto = {
  _id: string;
  rowNumber: number;
  displayName: string | null;
  plpUsername: string | null;
  mlbbNickname: string | null;
  mlbbId: string | null;
  role: string | null;
  mainHero?: string | null;
  ageRange?: string | null;
  rank: string | null;
  city: string | null;
  province: string | null;
  email: string | null;
  phone: string | null;
  status: MemberStatus;
  duplicateKey: string | null;
  rawRow?: string;
  createdAt: number;
  updatedAt: number;
  // Present on the Phase 3 export feed (listMemberRowsForExport); optional
  // because the Phase 1 listMemberDatabaseRows feed omits them.
  matchedClerkUserId?: string | null;
  matchedProfileId?: string | null;
  canonicalMemberDatabaseRowId?: string | null;
  note?: string | null;
};

export type ListResult = { total: number; capped: boolean; rows: MemberRowDto[] };

// ---------------------------------------------------------------------------
// Pending member claims (admin review)
// ---------------------------------------------------------------------------

export type ClaimRowDto = {
  _id: string;
  displayName: string | null;
  plpUsername: string | null;
  mlbbNickname: string | null;
  mlbbId: string | null;
  role: string | null;
  rank: string | null;
  city?: string | null;
  province?: string | null;
  status: MemberStatus;
  emailMasked: string | null;
  email: string | null;
};

export type PendingClaim = {
  _id: string;
  requesterName: string | null;
  requesterEmailMasked: string | null;
  matchReason: string;
  confidence: string | null;
  note: string | null;
  requestedAt: number;
  row: ClaimRowDto | null;
};

export type ClaimedMember = {
  memberRowId: string;
  memberName: string | null;
  plpUsername: string | null;
  mlbbName: string | null;
  mlbbId: string | null;
  city: string | null;
  province: string | null;
  claimedAt: number | null;
  claimedByDisplayName: string;
  claimedByUsername: string | null;
  claimedByAvatarUrl: string | null;
  claimMethod: "auto_match" | "admin_approved" | "manual_claim" | "legacy/imported";
  status: "claimed";
};

// ---------------------------------------------------------------------------
// Import History tab
// ---------------------------------------------------------------------------

export type ImportListItem = {
  _id: string;
  fileName: string;
  uploadedBy: string | null;
  uploadedAt: number;
  rowCount: number;
  importedCount: number;
  duplicateCount: number;
  needsReviewCount: number;
  invalidCount: number;
  status: string;
  source: string;
};

export type ImportDetail = ImportListItem & {
  skippedCount: number;
  columnMapping: string | null;
  errorMessage: string | null;
};

// ---------------------------------------------------------------------------
// Duplicate Resolver tab
// ---------------------------------------------------------------------------

export type DuplicateResolverGroup = {
  groupId: string;
  groupKey: string;
  groupKeyMasked: string;
  count: number;
  groupType: DuplicateReasonLocal;
  confidence: "strong" | "medium";
  suggestedCanonicalId: string | null;
  rows: MemberRowDto[];
};

export type DuplicateReasonLocal = "email" | "mlbbId" | "plpUsername" | "phone";

// ---------------------------------------------------------------------------
// Audit Log tab
// ---------------------------------------------------------------------------

export type AuditLog = {
  _id: string;
  action: string;
  actorLabel: string | null;
  memberDatabaseRowId: string | null;
  importId: string | null;
  claimId: string | null;
  before: string | null;
  after: string | null;
  metadata: string | null;
  createdAt: number;
};
