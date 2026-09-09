import type {
  HermesFeatureCategory,
  HermesFeatureKey,
  HermesRuntimeHealth,
} from "../../convex/hermesOpsModel";

export type HermesOpsFeature = {
  featureKey: HermesFeatureKey;
  category: HermesFeatureCategory;
  label: string;
  description: string;
  availabilityReason: string;
  available: boolean;
  defaultEnabled: boolean;
  configuredEnabled: boolean;
  enabled: boolean;
  updatedAt: number | null;
};

export type HermesOpsHealth = {
  mainGroupReachable?: boolean;
  mainGroupAdmin?: boolean;
  guardianGroupReachable?: boolean;
  convexReachable?: boolean;
  connectedWhatsAppAccount?: string;
  whatsappIdentityMatch?: boolean;
  welcomeGuard?: {
    status: "Active" | "Disabled" | "Error";
    listenerRegistered: boolean;
    lastEventAt?: number;
    lastWelcomeSentAt?: number;
    lastError?: string;
  };
  communitySummary?: {
    registered: boolean;
    enabled: boolean;
    status: "Active" | "Disabled" | "Error";
    lastScheduledRunAt?: number;
    lastGeneratedAt?: number;
    lastDeliveredAt?: number;
    lastDeliveryError?: string;
    nextRunAt?: number;
    error?: string;
  };
  lastCommunitySummaryAt?: number;
  lastOnboardingCronAt?: number;
  lastOpsDigestAt?: number;
  lastDailyOpsAt?: number;
  lastJoinRequestAt?: number;
  lastWebsiteSyncAt?: number;
  pendingHumanHandoff?: number;
  lastInboundDmAt?: number;
  lastRoutedDmAt?: number;
  lastClassifiedDmAt?: number;
  lastTelemetryWriteAt?: number;
  lastBotResponseAt?: number;
  lastHumanHandledDmAt?: number;
  lastHumanHandoffAt?: number;
  lastProcessedDmAt?: number;
  pendingDmCount?: number;
  processingDmCount?: number;
  failedDmCount?: number;
  replyEnabled?: boolean;
  aiFallbackEnabled?: boolean;
  invitationAutomationEnabled?: boolean;
  autoJoinApprovalEnabled?: boolean;
  reconciliationWriteEnabled?: boolean;
  batchLimit?: number;
  reconciliationBatchLimit?: number;
  classificationCacheHits?: number;
  learnedPatternMatches?: number;
  reconciliation?: {
    websitePending?: number;
    whatsappPendingRequests?: number;
    waitingEligibility?: number;
    waitingForMember?: number;
    readyForOnboarding?: number;
    eligibleBacklog?: number;
    processedThisRun?: number;
    remaining?: number;
    manualReview?: number;
    errors?: number;
    lastScanAt?: number;
    dryRun?: boolean;
  };
  dmPipelineStatus?: "Healthy" | "Idle" | "Degraded" | "Error";
};

export type HermesOpsSnapshot = {
  agent: {
    agentId: string;
    name: string;
    environment: string | null;
    version: string | null;
    capabilities: string[];
    lastHeartbeatAt: number | null;
    whatsappConnected: boolean | null;
    queueDepth: number | null;
    lastActivityAt: number | null;
    lastActivityType: string | null;
    runtimeStartedAt: number | null;
    opsHealth: HermesOpsHealth | null;
    tournamentOps: {
      enabled: boolean;
      todayScheduled: number;
      todayCompleted: number;
      upcoming: number;
      needsAttention: number;
      nextReminderAt: number | null;
      nextReminderLabel: string | null;
      updatedAt: number;
    } | null;
  } | null;
  runtimeHealth: HermesRuntimeHealth;
  heartbeatAgeMs: number | null;
  features: HermesOpsFeature[];
  events: Array<{
    eventType: string;
    category: string;
    status: string;
    targetType: string | null;
    targetReference: string | null;
    message: string | null;
    createdAt: number;
    processedAt: number | null;
    errorCode: string | null;
    errorSummary: string | null;
  }>;
  observability: {
    periods: Record<"today" | "days7" | "days30", HermesOpsPeriod>;
    topIntents: HermesOpsIntentMetric[];
    needsAttention: HermesOpsAttention[];
    learningSuggestions: HermesLearningSuggestion[];
    responseQuality: HermesResponseQuality;
  };
};

export type HermesOpsIntentMetric = {
  intent: string;
  count: number;
  share: number;
  resolutionRate: number;
  humanHandoffCount: number;
  repeatedQuestionCount: number;
};

export type HermesOpsAssistantMetrics = {
  totalConversations: number;
  uniqueMembers: number;
  automaticallyResolved: number;
  adminDeflectionRate: number;
  resolutionRate: number;
  humanHandoffs: number;
  unresolvedHumanHandoffs: number;
  humanHandoffRate: number;
  unknownIntents: number;
  repeatedQuestions: number;
  repeatedQuestionRate: number;
  confusedFollowups: number;
  intentMetrics: HermesOpsIntentMetric[];
};

export type HermesOpsPeriod = {
  assistant: HermesOpsAssistantMetrics;
  operations: {
    onboarding: {
      candidatesFound: number;
      invitationsSent: number;
      firstInvitations: number;
      reminderInvitations: number;
      waitingEligibility: number;
      waitingToJoin: number;
      skippedCooldown: number;
      joined: number;
      expired: number;
      invitationFailures: number;
      manualReview: number;
      failed: number;
    };
    joinRequests: {
      received: number;
      autoApproved: number;
      held: number;
      failed: number;
      pendingSynchronization: number;
    };
    holdReasons: Array<{ reason: string; count: number }>;
    totalEvents: number;
  };
};

export type HermesOpsAttention = {
  identity: string | null;
  reason: string;
  timestamp: number;
  status: string;
  eventType: string;
};

export type HermesLearningSuggestion = {
  patternId: string;
  suggestedIntent: string;
  occurrenceCount: number;
  representativeExamples: string[];
  confidence: number;
  state: "CANDIDATE" | "APPROVED" | "REJECTED" | "ACTIVE";
  updatedAt: number;
};

export type HermesResponseQuality = {
  resolutionRate: number;
  highestResolutionIntent: { intent: string; resolutionRate: number } | null;
  lowestResolutionIntent: { intent: string; resolutionRate: number } | null;
  repeatedQuestions: number;
  confusedFollowups: number;
  humanHandoffRate: number;
};

export function hermesRuntimeLabel(status: HermesRuntimeHealth): string {
  return {
    online: "Online",
    degraded: "Degraded",
    offline: "Offline",
    unknown: "Unknown",
  }[status];
}
export function hermesRuntimeDescription(status: HermesRuntimeHealth): string {
  return {
    online: "Heartbeat berjalan normal.",
    degraded: "Heartbeat mulai tertinggal.",
    offline: "Heartbeat lebih dari 5 menit.",
    unknown: "Belum terhubung ke control plane.",
  }[status];
}

export function formatHermesHeartbeatAge(ageMs: number | null): string {
  if (ageMs === null) return "Belum ada heartbeat";
  if (ageMs < 60_000) return "barusan";
  const minutes = Math.floor(ageMs / 60_000);
  if (minutes < 60) return `${minutes} menit lalu`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} jam lalu`;
  return `${Math.floor(hours / 24)} hari lalu`;
}

export function hermesFeatureStatus(feature: HermesOpsFeature | undefined): string {
  if (!feature) return "Unknown";
  if (!feature.available) return "Tidak tersedia";
  return feature.enabled ? "Aktif" : "Nonaktif";
}

export type HermesFeatureControlState = "on" | "off" | "unavailable" | "saving";

export function getHermesFeatureControlState(
  feature: HermesOpsFeature,
  saving: boolean,
): HermesFeatureControlState {
  if (saving) return "saving";
  if (!feature.available) return "unavailable";
  return feature.enabled ? "on" : "off";
}

export function getHermesFeatureControlText(
  feature: HermesOpsFeature,
  saving: boolean,
): { label: string; interactive: boolean; reason: string | null } {
  const state = getHermesFeatureControlState(feature, saving);
  if (state === "saving") return { label: "Menyimpan…", interactive: false, reason: null };
  if (state === "unavailable") {
    return {
      label: "Tidak tersedia",
      interactive: false,
      reason: feature.availabilityReason || "Worker belum terhubung.",
    };
  }
  return { label: state === "on" ? "Aktif" : "Nonaktif", interactive: true, reason: null };
}
