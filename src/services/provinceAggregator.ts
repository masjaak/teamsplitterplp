import type { MemberRow } from "./excelParser";

export interface ProvinceData {
  province: string;
  provinceId?: string;
  count: number;
}

export type Intensity = "low" | "medium" | "high" | "very-high";

export const INTENSITY_STYLE: Record<Intensity, { color: string; glow: number; label: string }> = {
  low: { color: "#22c55e", glow: 0.12, label: "Low" },
  medium: { color: "#eab308", glow: 0.22, label: "Medium" },
  high: { color: "#f97316", glow: 0.34, label: "High" },
  "very-high": { color: "#ef4444", glow: 0.48, label: "Very High" },
};

export function getIntensity(count: number): Intensity {
  if (count <= 10) return "low";
  if (count <= 25) return "medium";
  if (count <= 50) return "high";
  return "very-high";
}

export function aggregateByProvince(members: MemberRow[]): ProvinceData[] {
  const map = new Map<string, number>();
  for (const m of members) {
    const key = m.province.trim();
    map.set(key, (map.get(key) || 0) + 1);
  }
  return [...map.entries()]
    .map(([province, count]) => ({ province, count }))
    .sort((a, b) => b.count - a.count);
}
