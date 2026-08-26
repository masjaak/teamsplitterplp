export const MARITAL_STATUS_OPTIONS = [
  { value: "married", label: "Menikah", description: "Saat ini sudah menikah." },
  {
    value: "divorced",
    label: "Duda karena perceraian",
    description: "Pernah menikah dan berstatus duda karena perceraian.",
  },
  {
    value: "widowed",
    label: "Duda karena pasangan meninggal",
    description: "Pernah menikah dan berstatus duda karena pasangan meninggal.",
  },
  { value: "never_married", label: "Belum menikah", description: "Belum pernah menikah." },
] as const;

export type MaritalStatus = (typeof MARITAL_STATUS_OPTIONS)[number]["value"];
export type EligibleMaritalStatus = Exclude<MaritalStatus, "never_married">;

export const DISCOVERY_SOURCE_OPTIONS = [
  { value: "instagram", label: "Instagram" },
  { value: "threads", label: "Threads" },
  { value: "tiktok", label: "TikTok" },
  { value: "youtube", label: "YouTube" },
  { value: "friend", label: "Teman" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "event_tournament", label: "Event / Tournament" },
  { value: "other", label: "Lainnya" },
] as const;

export type DiscoverySource = (typeof DISCOVERY_SOURCE_OPTIONS)[number]["value"];

export function isMaritalStatus(value: string | undefined): value is MaritalStatus {
  return MARITAL_STATUS_OPTIONS.some((option) => option.value === value);
}

export function isEligibleMaritalStatus(value: string | undefined): value is EligibleMaritalStatus {
  return value === "married" || value === "divorced" || value === "widowed";
}

export function isDiscoverySource(value: string | undefined): value is DiscoverySource {
  return DISCOVERY_SOURCE_OPTIONS.some((option) => option.value === value);
}

export function getMaritalStatusLabel(value: string | undefined): string {
  return (
    MARITAL_STATUS_OPTIONS.find((option) => option.value === value)?.label ??
    "Status pernikahan belum tersedia"
  );
}

export function getDiscoverySourceLabel(value: string | undefined): string {
  return DISCOVERY_SOURCE_OPTIONS.find((option) => option.value === value)?.label ?? "Belum diisi";
}

export function getCommunityFitFlags(reasonToJoin: string | undefined): string[] {
  return (reasonToJoin?.trim().length ?? 0) < 30 ? ["low_signal_join_reason"] : [];
}
