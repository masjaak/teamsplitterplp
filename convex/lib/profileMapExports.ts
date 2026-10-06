import type { QueryCtx } from "../_generated/server";
import type { ProfileDoc } from "./profileModel";
import { storedMemberStatus } from "./profileMembershipPolicy";

export async function listMapAggregateExportRowsImpl(ctx: QueryCtx, args: { includePending?: boolean }) {
  const rows = (await ctx.db.query("profiles").collect()) as ProfileDoc[];
  const buckets = new Map<
    string,
    {
      province: string;
      cityOrRegency: string;
      memberCount: number;
      verifiedMemberCount: number;
      pendingCount: number;
      updatedAt: number;
    }
  >();

  for (const row of rows) {
    const status = storedMemberStatus(row);
    if (!status) continue;
    if (status !== "verified_member" && !(args.includePending && status === "pending_review")) {
      continue;
    }
    const province = row.province?.trim();
    const city = row.cityOrRegency?.trim();
    if (!province || !city) continue;
    const key = `${row.provinceNormalized || province.toLowerCase()}|${
      row.cityOrRegencyNormalized || city.toLowerCase()
    }`;
    const bucket = buckets.get(key) ?? {
      province,
      cityOrRegency: city,
      memberCount: 0,
      verifiedMemberCount: 0,
      pendingCount: 0,
      updatedAt: 0,
    };
    bucket.memberCount += 1;
    if (status === "verified_member") bucket.verifiedMemberCount += 1;
    if (status === "pending_review") bucket.pendingCount += 1;
    bucket.updatedAt = Math.max(bucket.updatedAt, row.updatedAt ?? 0);
    buckets.set(key, bucket);
  }

  return { rows: Array.from(buckets.values()).sort((a, b) => b.memberCount - a.memberCount) };
}

export async function listMemberDetailExportRowsImpl(ctx: QueryCtx) {
  const rows = (await ctx.db.query("profiles").collect()) as ProfileDoc[];
  return {
    rows: rows.map((row) => ({
      displayName: row.displayName ?? row.ingameNicknameDisplay ?? row.ingameNickname ?? "",
      plpUsername: row.plpUsername ?? "",
      mlbbNickname: row.ingameNicknameDisplay ?? row.ingameNickname ?? "",
      mainRole: row.mainRole ?? "",
      currentRank: row.currentRank ?? "",
      province: row.province ?? "",
      cityOrRegency: row.cityOrRegency ?? "",
      memberStatus: storedMemberStatus(row) ?? "needs_update",
      submittedAt: row.submittedAt ?? row.createdAt ?? "",
      approvedAt: row.approvedAt ?? "",
    })),
  };
}

export async function listPublicMapAggregateImpl(ctx: QueryCtx) {
  const rows = (await ctx.db
    .query("profiles")
    .withIndex("by_memberStatus", (q) => q.eq("memberStatus", "verified_member"))
    .collect()) as ProfileDoc[];
  const buckets = new Map<
    string,
    { province: string; cityOrRegency: string; memberCount: number }
  >();
  for (const row of rows) {
    const province = row.province?.trim();
    const city = row.cityOrRegency?.trim();
    if (!province || !city) continue;
    const key = `${row.provinceNormalized || province.toLowerCase()}|${
      row.cityOrRegencyNormalized || city.toLowerCase()
    }`;
    const bucket = buckets.get(key) ?? { province, cityOrRegency: city, memberCount: 0 };
    bucket.memberCount += 1;
    buckets.set(key, bucket);
  }
  return Array.from(buckets.values()).sort((a, b) => b.memberCount - a.memberCount);
}
