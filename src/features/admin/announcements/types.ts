export type Announcement = {
  _id: string;
  title: string;
  body: string;
  link?: string;
  imageUrl?: string;
  recipientCount: number;
  successCount: number;
  failureCount: number;
  sentAt: number;
  inboxRecipientCount?: number;
  pushReadyMemberCount?: number;
  deviceAttemptCount?: number;
  profilesWithoutSubscription?: number;
  invalidEndpointCount?: number;
  temporaryFailureCount?: number;
  configIncidentCount?: number;
  retryCount?: number;
  operationState?: string;
  legacyDeliveryDetails?: boolean;
};

export type AudienceStats = {
  totalProfiles: number;
  activeMembers: number;
  notificationMembers: number;
  pushActiveMembers: number;
  activePushDevices: number;
  pushSubscribers: number;
  pushUsers: number;
  targetMembers: number;
  inboxEligibleProfiles: number;
  inactivePushDevices: number;
  vapidMismatchDevices: number;
  expiredEndpoints: number;
  lastSuccessfulPushAt: number | null;
};

export type PushActionResult = {
  configured: boolean;
  reason?: "not_configured";
  recipients: number;
  pushRecipients: number;
  attempted: number;
  sent: number;
  failed: number;
  removedOrInactive: number;
  success: number;
  failure: number;
  inboxCreated: number | boolean;
  pushQueued: number | boolean;
  subscriptionsFound: number;
};

export type DeliveryRow = {
  _id: string;
  profileKey: string;
  memberName: string | null;
  deviceLabel: string | null;
  status: "delivered" | "failed" | "skipped";
  resultCategory: string;
  errorCode: string | null;
  errorMessage: string | null;
  retryCount: number;
  createdAt: number;
};

