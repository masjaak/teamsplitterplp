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
  available: boolean;
  defaultEnabled: boolean;
  configuredEnabled: boolean;
  enabled: boolean;
  updatedAt: number | null;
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
  if (!feature.available) return "Belum terhubung";
  return feature.enabled ? "Enabled" : "Disabled";
}
