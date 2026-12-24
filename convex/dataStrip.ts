type AnyRow = Record<string, unknown>;

function withDefined<T extends Record<string, unknown>>(row: T): T {
  return Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined)) as T;
}

function record(value: unknown): AnyRow | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as AnyRow)
    : null;
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

const PUBLIC_PLAYER_FALLBACK = "Member PLP";

function safePublicDisplayValue(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text) return null;
  if (/\S+@\S+\.\S+/.test(text)) return null;
  if (/^(?:user|profile)_[a-z0-9_-]{8,}$/i.test(text)) return null;

  const digits = text.replace(/\D/g, "");
  if (digits.length >= 8 && digits.length <= 15) return null;
  return text;
}

export function resolvePublicDisplayName(candidates: {
  approvedNickname?: unknown;
  plpUsername?: unknown;
  displayName?: unknown;
  legacyDisplayName?: unknown;
}): string {
  for (const candidate of [
    candidates.approvedNickname,
    candidates.plpUsername,
    candidates.displayName,
    candidates.legacyDisplayName,
  ]) {
    const safe = safePublicDisplayValue(candidate);
    if (safe) return safe;
  }
  return PUBLIC_PLAYER_FALLBACK;
}

function publicDistributionData(value: unknown): string {
  let parsed: AnyRow | null = null;
  try {
    parsed = record(typeof value === "string" ? JSON.parse(value) : value);
  } catch {
    // A malformed stored aggregate must fail closed without changing the row.
  }

  const cities = (Array.isArray(parsed?.cities) ? parsed.cities : []).flatMap((value) => {
    const row = record(value);
    if (!row || typeof row.city !== "string" || typeof row.province !== "string") return [];
    return [
      withDefined({
        cityId: typeof row.cityId === "string" ? row.cityId : undefined,
        locationId: typeof row.locationId === "string" ? row.locationId : undefined,
        provinceId: typeof row.provinceId === "string" ? row.provinceId : undefined,
        city: row.city,
        province: row.province,
        count: finiteNumber(row.count),
        entityType: row.entityType === "kota" || row.entityType === "kabupaten" ? row.entityType : undefined,
        lat: finiteNumber(row.lat),
        lng: finiteNumber(row.lng),
        resolved: typeof row.resolved === "boolean" ? row.resolved : undefined,
        approx: typeof row.approx === "boolean" ? row.approx : undefined,
      }),
    ];
  });
  const provinces = (Array.isArray(parsed?.provinces) ? parsed.provinces : []).flatMap((value) => {
    const row = record(value);
    if (!row || typeof row.province !== "string") return [];
    return [withDefined({
      provinceId: typeof row.provinceId === "string" ? row.provinceId : undefined,
      province: row.province,
      count: finiteNumber(row.count),
    })];
  });

  return JSON.stringify({ cities, provinces });
}

export function toPublicPlayerRow(row: AnyRow) {
  const displayName = resolvePublicDisplayName({
    approvedNickname: row.nickname,
    legacyDisplayName: row.name,
  });
  return withDefined({
    _id: row._id,
    name: displayName,
    nickname: displayName,
    mainRole: row.mainRole,
    secondaryRole: row.secondaryRole,
    rank: row.rank,
    rankStars: row.rankStars,
    status: row.status,
    isValid: row.isValid,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    roomId: row.roomId,
    roomCode: row.roomCode,
    teamName: row.teamName,
    assignedRole: row.assignedRole,
    mood: row.mood,
    registeredTeamName: row.registeredTeamName,
    isCaptain: row.isCaptain,
  });
}

export function toPublicDistributionSnapshot(row: AnyRow) {
  return withDefined({
    _id: row._id,
    name: row.name,
    status: row.status,
    uploadedBy: "Admin",
    uploadedAt: row.uploadedAt,
    totalMembers: row.totalMembers,
    totalCities: row.totalCities,
    totalProvinces: row.totalProvinces,
    coverage: row.coverage,
    data: publicDistributionData(row.data),
    generatedAt: row.generatedAt,
    publishedAt: row.publishedAt,
    sourceMemberCount: row.sourceMemberCount,
    createdAt: row.createdAt,
  });
}

export function toAdminDistributionSnapshot(row: AnyRow) {
  return withDefined({
    _id: row._id,
    name: row.name,
    status: row.status,
    uploadedBy: row.uploadedBy,
    uploadedAt: row.uploadedAt,
    totalMembers: row.totalMembers,
    totalCities: row.totalCities,
    totalProvinces: row.totalProvinces,
    coverage: row.coverage,
    data: row.data,
    members: row.members,
    generatedAt: row.generatedAt,
    publishedAt: row.publishedAt,
    sourceMemberCount: row.sourceMemberCount,
    sourceUpdatedAt: row.sourceUpdatedAt,
    unknownLocationCount: row.unknownLocationCount,
    sourceDiagnostics: row.sourceDiagnostics,
    sourceVersion: row.sourceVersion,
    sourceFingerprint: row.sourceFingerprint,
    generatedBy: row.generatedBy,
    signedUserCount: row.signedUserCount,
    profileCount: row.profileCount,
    verifiedMemberCount: row.verifiedMemberCount,
    mappableMemberCount: row.mappableMemberCount,
    missingLocationCount: row.missingLocationCount,
    unresolvedLocationCount: row.unresolvedLocationCount,
    coordinateFailureCount: row.coordinateFailureCount,
    rawOnlyLocationCount: row.rawOnlyLocationCount,
    profileLocationCount: row.profileLocationCount,
    importedFallbackCount: row.importedFallbackCount,
    conflictCount: row.conflictCount,
    excludedPendingCount: row.excludedPendingCount,
    excludedNeedsReviewCount: row.excludedNeedsReviewCount,
    excludedRejectedCount: row.excludedRejectedCount,
    excludedBannedCount: row.excludedBannedCount,
    excludedBlockedCount: row.excludedBlockedCount,
    excludedUnclassifiedCount: row.excludedUnclassifiedCount,
    createdAt: row.createdAt,
  });
}

export function toAdminAuditRow(row: AnyRow) {
  return withDefined({
    _id: row._id,
    roomId: row.roomId,
    action: row.action,
    actorLabel: row.actorLabel,
    targetType: row.targetType,
    targetId: row.targetId,
    targetLabel: row.targetLabel,
    before: row.before,
    after: row.after,
    createdAt: row.createdAt,
  });
}

export function toPublicTournamentResponseRow(row: AnyRow) {
  return {
    _id: row._id,
    response: row.response,
    updatedAt: row.updatedAt,
  };
}

export function toAdminTournamentResponseRow(row: AnyRow, profile: AnyRow | null | undefined) {
  return {
    ...toPublicTournamentResponseRow(row),
    note: row.note ?? null,
    ingameNickname: profile?.ingameNickname ?? "(unknown)",
    mainRole: profile?.mainRole ?? null,
    currentRank: profile?.currentRank ?? null,
  };
}

export function toPublicAttendanceRow(row: AnyRow) {
  return {
    _id: row._id,
    status: row.status,
    checkInAt: row.checkInAt ?? null,
    checkInMethod: row.checkInMethod ?? null,
    updatedAt: row.updatedAt,
  };
}

export function toAdminAttendanceRow(row: AnyRow, profile: AnyRow | null | undefined) {
  return {
    ...toPublicAttendanceRow(row),
    clerkUserId: row.clerkUserId,
    notes: row.notes ?? null,
    ingameNickname: profile?.ingameNickname ?? "(unknown)",
    mainRole: profile?.mainRole ?? null,
    currentRank: profile?.currentRank ?? null,
  };
}

/** `ingameNickname` is the lowercase lookup key; members see the casing they typed. */
export function memberNickname(row: AnyRow) {
  const display = row.ingameNicknameDisplay;
  return typeof display === "string" && display.trim() ? display.trim() : row.ingameNickname;
}

export function toSafeMemberPickerOption(row: AnyRow, joinedThisTournament: boolean) {
  return withDefined({
    _id: row._id,
    ingameNickname: memberNickname(row),
    avatar: row.avatar ?? null,
    mainRole: row.mainRole,
    currentRank: row.currentRank,
    joinedThisTournament,
  });
}

export function toPreferredTeammateRow(row: AnyRow) {
  return withDefined({
    _id: row._id,
    ingameNickname: memberNickname(row),
    avatar: row.avatar ?? null,
    mainRole: row.mainRole,
    currentRank: row.currentRank,
  });
}
