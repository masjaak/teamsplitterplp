export type InviteStatusData = {
  inboxCreatedAt: number | null;
  pushStatus: "queued" | "no_subscription" | "sent" | "partial_failure" | "failed" | null;
  openedAt: number | null;
  ctaClickedAt: number | null;
  skippedAt: number | null;
  expiresAt: number | null;
};

export type Preview = {
  selectedRows: number;
  eligibleRecipients: number;
  skippedRecipients: number;
  skippedByReason: Record<string, number>;
  activePushRecipients: number;
  withoutPushRecipients: number;
  gate: { allowed: boolean; reason?: string };
  gateMode: "disabled" | "controlled_test" | "production_enabled";
  recipientPolicy: "controlled_allowlist" | "admin_selected";
  maximumRecipients: number;
  expiresAt: number | null;
  maskedInviteUrl: string;
  inboxPreview: { title: string; body: string };
  pushPreview: string;
};

export type InviteSelectionFilter = {
  search?: string;
  inviteStatus:
    | "all"
    | "Belum Diundang"
    | "Inbox Terkirim"
    | "Undangan Dibuka"
    | "Link Dibuka"
    | "Undangan Kedaluwarsa"
    | "Gagal Diproses";
  claimStatus: "all" | "none" | "pending" | "confirmed" | "rejected";
};

export type SelectionPreview = {
  selectedCount: number;
  profileIds: string[];
  maximumRecipients: number;
  overLimit: boolean;
  capped: boolean;
};

export type ReviewPreview = {
  selectedCount: number;
  eligibleCount: number;
  skippedCount: number;
  skippedByReason: Record<string, number>;
  activePushRecipients: number;
  withoutPushRecipients: number;
  allowed: boolean;
  blockedReason: string | null;
};

export type Campaign = {
  campaignId: string;
  title: string;
  status: string;
  createdAt: number;
  snapshotRecipientCount: number;
  processedCount: number;
  inboxCreatedCount: number;
  inboxIdempotentCount?: number;
  skippedCount: number;
  maskedInviteUrl: string;
  expiresAt: number | null;
};

export type CampaignDetail = {
  campaign: Campaign;
  summary: {
    recipients: number;
    selected?: number;
    eligible?: number;
    inboxCreated: number;
    inboxIdempotent?: number;
    inboxDelivered?: number;
    skipped: number;
    alreadyInvited?: number;
    alreadyJoined?: number;
    invalid?: number;
    pushTargets?: number;
    pushSent: number;
    noSubscription: number;
    pushFailed: number;
    opened: number;
    clicked: number;
    countsReconciled?: boolean;
  };
  recipients: {
    page: Array<{
      recipientId: string;
      displayName: string;
      processingState: string;
      inboxCreatedAt: number | null;
      pushStatus: InviteStatusData["pushStatus"];
      openedAt: number | null;
      ctaClickedAt: number | null;
      skippedAt: number | null;
      skipReason: string | null;
    }>;
  };
  audit: Array<{ _id: string; action: string; actorLabel?: string; createdAt: number }>;
};
