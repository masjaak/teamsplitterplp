import {
  buildCanonicalCommunityCensus,
  censusMapSummary,
  type CensusMemberRowInput,
  type CensusProfileInput,
  type CensusSignedUserInput,
} from "../../../convex/communityCensus.ts";
import { canonicalLocationKey } from "../../../convex/canonicalLocation.ts";

const DEV_URL = "https://rlbyswuwtbhssbicgeao.supabase.co";
const MAX_MEMBER_ROWS = 5_000;
const MAX_CANONICAL_ROWS = 100_000;
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "apikey, authorization, content-type, x-client-info",
};

type HandlerEnv = {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
};

type SourceData = {
  signedUsers: CensusSignedUserInput[];
  profiles: CensusProfileInput[];
  memberRows: CensusMemberRowInput[];
  previousData: {
    cities: Array<{
      city: string;
      province: string;
      cityId?: string;
      provinceId?: string;
      locationId?: string;
      entityType?: "kota" | "kabupaten";
      count: number;
      lat: number;
      lng: number;
      resolved: boolean;
      approx?: boolean;
      members: string[];
    }>;
    provinces: Array<{ province: string; provinceId?: string; count: number }>;
  } | null;
};

type HandlerOptions = {
  env: HandlerEnv;
  source: () => Promise<unknown>;
  now?: () => number;
};

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requiredString(row: JsonRecord, key: string): string {
  const value = row[key];
  if (typeof value !== "string" || value.length === 0) {
    throw new Error("source row invalid");
  }
  return value;
}

function optionalString(row: JsonRecord, key: string): string | undefined {
  const value = row[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new Error("source row invalid");
  return value;
}

function optionalNumber(row: JsonRecord, key: string): number | undefined {
  const value = row[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error("source row invalid");
  }
  return value;
}

function rows(value: unknown, key: string, maxRows: number): JsonRecord[] {
  if (!Array.isArray(value) || value.length > maxRows || !value.every(isRecord)) {
    throw new Error("source rows invalid");
  }
  return value;
}

function parsePreviousData(value: unknown): NonNullable<SourceData["previousData"]> | null {
  if (value === null || value === undefined) return null;
  if (!isRecord(value) || !Array.isArray(value.cities) || !Array.isArray(value.provinces)) {
    return null;
  }

  const cities = value.cities.slice(0, 5_000).flatMap((item) => {
    if (!isRecord(item)) return [];
    const entityType = item.entityType as "kota" | "kabupaten" | undefined;
    if (entityType !== undefined && entityType !== "kota" && entityType !== "kabupaten") {
      return [];
    }
    const count = item.count;
    const lat = item.lat;
    const lng = item.lng;
    const validLat = typeof lat === "number" && Number.isFinite(lat) && lat >= -90 && lat <= 90;
    const validLng = typeof lng === "number" && Number.isFinite(lng) && lng >= -180 && lng <= 180;
    if (typeof count !== "number" || !Number.isFinite(count) || count < 0 || !validLat || !validLng)
      return [];
    if (
      typeof item.city !== "string" ||
      !item.city ||
      typeof item.province !== "string" ||
      !item.province
    ) {
      return [];
    }
    return [
      {
        city: item.city,
        province: item.province,
        entityType,
        count,
        lat,
        lng,
        resolved: item.resolved === true,
        approx: item.approx === true,
        members: [],
      },
    ];
  });

  const provinces = value.provinces.slice(0, 500).flatMap((item) => {
    if (!isRecord(item) || typeof item.province !== "string" || !item.province) return [];
    const count = item.count;
    if (typeof count !== "number" || !Number.isFinite(count) || count < 0) return [];
    return [{ province: item.province, count }];
  });

  return { cities, provinces };
}

function parseSource(value: unknown): SourceData {
  if (!isRecord(value)) throw new Error("source invalid");

  const signedUsers = rows(value.signedUsers, "signedUsers", MAX_CANONICAL_ROWS).map((row) => ({
    clerkUserId: requiredString(row, "clerkUserId"),
    profileId: optionalString(row, "profileId"),
    createdAt: optionalNumber(row, "createdAt"),
    updatedAt: optionalNumber(row, "updatedAt"),
    lastSeenAt: optionalNumber(row, "lastSeenAt"),
  }));

  const profiles = rows(value.profiles, "profiles", MAX_CANONICAL_ROWS).map((row) => ({
    _id: requiredString(row, "_id"),
    clerkUserId: requiredString(row, "clerkUserId"),
    ingameNickname: optionalString(row, "ingameNickname"),
    displayName: optionalString(row, "displayName"),
    name: optionalString(row, "name"),
    plpUsername: optionalString(row, "plpUsername"),
    memberStatus: optionalString(row, "memberStatus"),
    moderationStatus: optionalString(row, "moderationStatus"),
    province: optionalString(row, "province"),
    provinceNormalized: optionalString(row, "provinceNormalized"),
    cityOrRegency: optionalString(row, "cityOrRegency"),
    cityOrRegencyNormalized: optionalString(row, "cityOrRegencyNormalized"),
    updatedAt: optionalNumber(row, "updatedAt"),
  }));

  const memberRows = rows(value.memberRows, "memberRows", MAX_MEMBER_ROWS).map((row) => ({
    id: requiredString(row, "id"),
    status: optionalString(row, "status"),
    province: optionalString(row, "province"),
    city: optionalString(row, "city"),
    name: optionalString(row, "name"),
    nickname: optionalString(row, "nickname"),
    matchedProfileId: optionalString(row, "matchedProfileId"),
    matchedClerkUserId: optionalString(row, "matchedClerkUserId"),
    updatedAt: optionalNumber(row, "updatedAt"),
  }));

  return {
    signedUsers,
    profiles,
    memberRows,
    previousData: parsePreviousData(value.previousData),
  };
}

function response(status: number, body: unknown): Response {
  return Response.json(body, {
    status,
    headers: { ...corsHeaders, "Cache-Control": "no-store" },
  });
}

function validEnv(env: HandlerEnv) {
  return env.SUPABASE_URL?.replace(/\/$/, "") === DEV_URL && Boolean(env.SUPABASE_SERVICE_ROLE_KEY);
}

function normalized(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

export function createPublicDistributionHandler({ env, source, now = Date.now }: HandlerOptions) {
  return async (request: Request): Promise<Response> => {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }
    if (request.method !== "GET") return response(405, { error: "method_not_allowed" });
    if (!validEnv(env)) return response(503, { error: "public_distribution_not_ready" });

    const url = new URL(request.url);
    const view = url.searchParams.get("view");
    if (view !== "summary" && view !== "city") return response(400, { error: "view_invalid" });

    const locationId = url.searchParams.get("locationId")?.trim() || undefined;
    const cityKey = url.searchParams.get("cityKey")?.trim() || locationId;
    const provinceKey = url.searchParams.get("provinceKey")?.trim() || undefined;
    if (
      view === "city" &&
      (!cityKey || cityKey.length > 160 || (provinceKey && provinceKey.length > 120))
    ) {
      return response(400, { error: "city_invalid" });
    }
    if (locationId && locationId.length > 160) return response(400, { error: "location_invalid" });

    try {
      const sourceData = parseSource(await source());
      const census = buildCanonicalCommunityCensus({
        ...sourceData,
        generatedAt: now(),
      });

      if (view === "summary") {
        return response(200, {
          live: censusMapSummary(census),
          previousData: sourceData.previousData,
        });
      }

      const targetLocationId =
        locationId ??
        (cityKey!.includes(":") ? cityKey! : canonicalLocationKey(cityKey!, provinceKey));
      let matches = census.resolvedMembers.filter(
        (member) => member.locationStatus === "mappable" && member.locationId === targetLocationId,
      );
      if (matches.length === 0 && !provinceKey && !locationId) {
        const cityName = normalized(cityKey!);
        matches = census.resolvedMembers.filter(
          (member) =>
            member.locationStatus === "mappable" && normalized(member.city ?? "") === cityName,
        );
      }
      const first = matches[0];
      return response(200, {
        status: matches.length ? "complete" : "zero_members",
        city: first?.city ?? cityKey,
        province: first?.province ?? provinceKey ?? "Unknown",
        aggregateCount: matches.length,
        members: matches.map((member) => member.displayName),
        visibleMemberCount: matches.length,
        unresolvedMemberCount: 0,
        consistencyStatus: matches.length ? "complete" : "zero_members",
        snapshotVersion: census.version,
        sourceFingerprint: census.sourceFingerprint,
      });
    } catch {
      console.error("[plp-public-distribution] source request failed");
      return response(502, { error: "public_distribution_unavailable" });
    }
  };
}
