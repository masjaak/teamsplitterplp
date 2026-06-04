// Frontend wrappers around the Convex `distributionSnapshots` module.
import { anyApi } from "convex/server";
import { getConvexClient } from "./convex";
import type { CityData } from "@/services/locationAggregator";
import type { ProvinceData } from "@/services/provinceAggregator";

const api = anyApi;

export interface SnapshotData {
  cities: CityData[];
  provinces: ProvinceData[];
}

export interface DistributionSnapshot {
  id: string;
  name: string;
  status: "active" | "archived";
  uploadedBy: string;
  uploadedAt: number;
  totalMembers: number;
  totalCities: number;
  totalProvinces: number;
  coverage: number;
  data: SnapshotData;
}

export interface SnapshotRow {
  _id: string;
  name: string;
  status: string;
  uploadedBy: string;
  uploadedAt: number;
  totalMembers: number;
  totalCities: number;
  totalProvinces: number;
  coverage: number;
  data: string;
}

export function rowToSnapshot(r: SnapshotRow): DistributionSnapshot {
  return {
    id: r._id,
    name: r.name,
    status: r.status === "active" ? "active" : "archived",
    uploadedBy: r.uploadedBy,
    uploadedAt: r.uploadedAt,
    totalMembers: r.totalMembers,
    totalCities: r.totalCities,
    totalProvinces: r.totalProvinces,
    coverage: r.coverage,
    data: JSON.parse(r.data) as SnapshotData,
  };
}

function client() {
  const c = getConvexClient();
  if (!c) throw new Error("Missing Convex environment variable: VITE_CONVEX_URL");
  return c;
}

export interface PublishInput {
  name: string;
  uploadedBy: string;
  totalMembers: number;
  totalCities: number;
  totalProvinces: number;
  coverage: number;
  data: SnapshotData;
}

export async function publishSnapshot(input: PublishInput): Promise<string> {
  const { data, ...rest } = input;
  return (await client().mutation(api.distributionSnapshots.publish, {
    ...rest,
    data: JSON.stringify(data),
  })) as string;
}

export async function archiveSnapshot(id: string): Promise<void> {
  await client().mutation(api.distributionSnapshots.archive, { id });
}

export async function activateSnapshot(id: string): Promise<void> {
  await client().mutation(api.distributionSnapshots.setActive, { id });
}

export async function deleteSnapshot(id: string): Promise<void> {
  await client().mutation(api.distributionSnapshots.remove, { id });
}
