export const HERMES_AGENT_ID = "plp-hermes";

export const HERMES_RUNTIME_THRESHOLDS_MS = {
  online: 2 * 60 * 1000,
  degraded: 5 * 60 * 1000,
} as const;

export type HermesRuntimeHealth = "online" | "degraded" | "offline" | "unknown";
export type HermesFeatureCategory = "Community" | "Operations" | "Tournament";
export type HermesFeatureKey =
  | "community_collector"
  | "welcomer"
  | "daily_summary"
  | "weekly_summary"
  | "admin_bridge"
  | "chat_learning"
  | "tournament_reminder"
  | "tournament_write";

export type HermesFeatureDefinition = {
  featureKey: HermesFeatureKey;
  category: HermesFeatureCategory;
  label: string;
  description: string;
  availabilityReason: string;
  available: boolean;
  defaultEnabled: boolean;
};

export type HermesFeatureRow = {
  featureKey: string;
  enabled: boolean;
  updatedAt?: number;
};

export const HERMES_FEATURE_REGISTRY: readonly HermesFeatureDefinition[] = [
  {
    featureKey: "community_collector",
    category: "Community",
    label: "Chat Collector",
    description: "Mengumpulkan aktivitas grup Ngobrol Apa Aja Dah Pak.",
    availabilityReason: "",
    available: true,
    defaultEnabled: true,
  },
  {
    featureKey: "welcomer",
    category: "Community",
    label: "Welcomer",
    description: "Menyambut member baru di grup Ngobrol Apa Aja Dah Pak.",
    availabilityReason: "",
    available: true,
    defaultEnabled: true,
  },
  {
    featureKey: "daily_summary",
    category: "Community",
    label: "Daily Report",
    description: "Mengirim ringkasan pukul 12.00 dan 00.00 WIB.",
    availabilityReason: "",
    available: true,
    defaultEnabled: true,
  },
  {
    featureKey: "weekly_summary",
    category: "Community",
    label: "Weekly Report",
    description: "Menyiapkan ringkasan aktivitas mingguan grup.",
    availabilityReason: "",
    available: true,
    defaultEnabled: true,
  },
  {
    featureKey: "admin_bridge",
    category: "Operations",
    label: "Admin Bridge",
    description: "Mengirim event operasional Pakloginpakintern ke grup admin (Guardian).",
    availabilityReason: "Worker belum melaporkan capability Admin Bridge.",
    available: false,
    defaultEnabled: false,
  },
  {
    featureKey: "chat_learning",
    category: "Operations",
    label: "Supervised Chat Learning",
    description: "Mengumpulkan pola bahasa kandidat tanpa mengubah aturan PLP.",
    availabilityReason: "",
    available: true,
    defaultEnabled: true,
  },
  {
    featureKey: "tournament_reminder",
    category: "Tournament",
    label: "Match Reminder",
    description: "Mengirim reminder jadwal pertandingan.",
    availabilityReason: "Worker belum melaporkan capability Match Reminder.",
    available: false,
    defaultEnabled: false,
  },
  {
    featureKey: "tournament_write",
    category: "Tournament",
    label: "Score Command",
    description: "Mengizinkan update hasil pertandingan melalui command admin.",
    availabilityReason: "Worker capability Score Command belum tersedia.",
    available: false,
    defaultEnabled: false,
  },
] as const;

export function getHermesFeatureDefinition(featureKey: string) {
  return HERMES_FEATURE_REGISTRY.find((feature) => feature.featureKey === featureKey);
}

export function getHermesRuntimeHealth(
  lastHeartbeatAt: number | null | undefined,
  serverNowMs: number,
): HermesRuntimeHealth {
  if (
    typeof lastHeartbeatAt !== "number" ||
    !Number.isFinite(lastHeartbeatAt) ||
    typeof serverNowMs !== "number" ||
    !Number.isFinite(serverNowMs)
  ) {
    return "unknown";
  }

  const ageMs = Math.max(0, serverNowMs - lastHeartbeatAt);
  if (ageMs <= HERMES_RUNTIME_THRESHOLDS_MS.online) return "online";
  if (ageMs <= HERMES_RUNTIME_THRESHOLDS_MS.degraded) return "degraded";
  return "offline";
}

export function getHermesHeartbeatAgeMs(
  lastHeartbeatAt: number | null | undefined,
  serverNowMs: number,
): number | null {
  if (
    typeof lastHeartbeatAt !== "number" ||
    !Number.isFinite(lastHeartbeatAt) ||
    typeof serverNowMs !== "number" ||
    !Number.isFinite(serverNowMs)
  ) {
    return null;
  }
  return Math.max(0, serverNowMs - lastHeartbeatAt);
}

export function resolveHermesFeatureState(
  agentId: string,
  rows: readonly HermesFeatureRow[],
  capabilities: readonly string[] = [],
) {
  return HERMES_FEATURE_REGISTRY.map((definition) => {
    const latest = rows
      .filter((row) => row.featureKey === definition.featureKey)
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0];
    const configuredEnabled = latest?.enabled ?? definition.defaultEnabled;
    const workerAvailable =
      (definition.featureKey === "admin_bridge" && capabilities.includes("admin_bridge")) ||
      (definition.featureKey === "tournament_reminder" &&
        capabilities.includes("tournament_reminder"));
    const available = definition.available || workerAvailable;
    return {
      ...definition,
      agentId,
      available,
      configuredEnabled,
      enabled: available && configuredEnabled,
      updatedAt: latest?.updatedAt ?? null,
    };
  });
}
