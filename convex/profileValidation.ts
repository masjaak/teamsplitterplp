import { ConvexError } from "convex/values";
import {
  isDiscoverySource,
  isEligibleMaritalStatus,
  isMaritalStatus,
  type DiscoverySource,
  type MaritalStatus,
} from "../src/lib/onboarding-eligibility";
import { validateWhatsappNumber } from "../src/lib/whatsapp-number";
import { parseLegacyMlbbIdentity } from "../src/lib/mlbb-identity";
import { detectSuspiciousUserText, normalizePlainText, validateUsername } from "./lib/securityText";

export const PROFILE_ROLES = ["EXP", "Mid", "Jungle", "Gold", "Roam"] as const;
export const PROFILE_RANKS = [
  "Warrior",
  "Elite",
  "Master",
  "Grandmaster",
  "Epic",
  "Legend",
  "Mythic",
  "Mythical Honor",
  "Mythical Glory",
  "Mythical Immortal",
] as const;
export const PROFILE_PARTICIPATION_STATUSES = ["active", "paused"] as const;
export const PROFILE_REGISTRATION_MODES = ["solo", "team"] as const;
export const MEMBER_STATUSES = [
  "pending_review",
  "verified_member",
  "needs_review",
  "rejected",
  "banned",
] as const;
export const COMMUNITY_GROUP_OPTIONS = ["yes", "no"] as const;

const NICKNAME_MAX = 32;
const NAME_MAX = 80;
const ML_ID_MAX = 32;
const SERVER_MAX = 8;
const REGION_MAX = 80;
const USERNAME_MAX = 24;
const SHORT_TEXT_MAX = 80;
const REASON_MAX = 500;
const AVATAR_MAX = 2048;
const MLBB_ID_PATTERN = /^\d{4,16}$/;
const MLBB_SERVER_PATTERN = /^\d{1,6}$/;

type ProfileRole = (typeof PROFILE_ROLES)[number];
type ProfileRank = (typeof PROFILE_RANKS)[number];
type ParticipationStatus = (typeof PROFILE_PARTICIPATION_STATUSES)[number];
type RegistrationMode = (typeof PROFILE_REGISTRATION_MODES)[number];
export type MemberStatus = (typeof MEMBER_STATUSES)[number];
type CommunityGroupOption = (typeof COMMUNITY_GROUP_OPTIONS)[number];

export type { DiscoverySource, MaritalStatus } from "../src/lib/onboarding-eligibility";

export type CreateProfileInput = {
  displayName: string;
  plpUsername?: string;
  discordUsername?: string;
  whatsappName: string;
  ingameNickname: string;
  mobileLegendId?: string;
  mlbbId?: string;
  mlbbServer?: string;
  mlbbServerId?: string;
  mainRole: string;
  secondaryRole?: string;
  currentRank: string;
  currentRankStars?: number;
  usualPlayTime?: string;
  province: string;
  cityOrRegency: string;
  district?: string;
  alreadyJoinedCommunityGroup: string;
  referralName?: string;
  reasonToJoin: string;
  cultureConsent: boolean;
  registrationMode: string;
  avatar?: string;
  maritalStatus?: string;
  eligibilityAttested?: boolean;
  hasChildren?: boolean;
  discoverySource?: string;
};

export type ValidatedCreateProfileInput = {
  displayName: string;
  plpUsername?: string;
  discordUsername?: string;
  whatsappName: string;
  ingameNickname: string;
  ingameNicknameDisplay: string;
  mobileLegendId: string;
  mlbbId: string;
  mlbbServer?: string;
  mlbbServerId?: string;
  mainRole: ProfileRole;
  secondaryRole?: ProfileRole;
  currentRank: ProfileRank;
  currentRankStars?: number;
  usualPlayTime?: string;
  province: string;
  provinceNormalized: string;
  cityOrRegency: string;
  cityOrRegencyNormalized: string;
  district?: string;
  districtNormalized?: string;
  alreadyJoinedCommunityGroup: CommunityGroupOption;
  referralName?: string;
  reasonToJoin: string;
  cultureConsent: true;
  registrationMode: RegistrationMode;
  avatar?: string;
  hasChildren?: boolean;
  discoverySource?: DiscoverySource;
};

export type ProfilePatchInput = {
  displayName?: string;
  plpUsername?: string;
  discordUsername?: string;
  whatsappName?: string;
  ingameNickname?: string;
  mobileLegendId?: string;
  mlbbId?: string;
  mlbbServer?: string;
  mlbbServerId?: string;
  mainRole?: string;
  secondaryRole?: string;
  currentRank?: string;
  currentRankStars?: number;
  usualPlayTime?: string;
  province?: string;
  cityOrRegency?: string;
  district?: string;
  alreadyJoinedCommunityGroup?: string;
  referralName?: string;
  reasonToJoin?: string;
  cultureConsent?: boolean;
  participationStatus?: string;
  registrationMode?: string;
  avatar?: string;
};

export type ValidatedProfilePatch = {
  displayName?: string;
  plpUsername?: string;
  discordUsername?: string;
  whatsappName?: string;
  ingameNickname?: string;
  ingameNicknameDisplay?: string;
  mobileLegendId?: string;
  mlbbId?: string;
  mlbbServer?: string;
  mlbbServerId?: string;
  mainRole?: ProfileRole;
  secondaryRole?: ProfileRole;
  currentRank?: ProfileRank;
  currentRankStars?: number;
  usualPlayTime?: string;
  province?: string;
  provinceNormalized?: string;
  cityOrRegency?: string;
  cityOrRegencyNormalized?: string;
  district?: string;
  districtNormalized?: string;
  alreadyJoinedCommunityGroup?: CommunityGroupOption;
  referralName?: string;
  reasonToJoin?: string;
  cultureConsent?: true;
  participationStatus?: ParticipationStatus;
  registrationMode?: RegistrationMode;
  avatar?: string;
};

function isOneOf<T extends string>(value: string, options: readonly T[]): value is T {
  return (options as readonly string[]).includes(value);
}

function hasControlCharacter(value: string): boolean {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code <= 31 || (code >= 127 && code <= 159)) return true;
  }
  return false;
}

function cleanRequiredText(input: string, fieldLabel: string, max: number): string {
  const value = input.trim();
  if (!value) throw new ConvexError(`${fieldLabel} wajib diisi.`);
  if (hasControlCharacter(value)) {
    throw new ConvexError(`${fieldLabel} mengandung karakter tidak valid.`);
  }
  if (detectSuspiciousUserText(value).suspicious) {
    throw new ConvexError(`${fieldLabel} mengandung karakter tidak valid.`);
  }
  if (value.length > max) {
    throw new ConvexError(`${fieldLabel} terlalu panjang (max ${max} karakter).`);
  }
  return value;
}

function cleanOptionalText(
  input: string | undefined,
  fieldLabel: string,
  max: number,
): string | undefined {
  if (input === undefined) return undefined;
  const value = input.trim();
  if (!value) return undefined;
  if (hasControlCharacter(value)) {
    throw new ConvexError(`${fieldLabel} mengandung karakter tidak valid.`);
  }
  if (detectSuspiciousUserText(value).suspicious) {
    throw new ConvexError(`${fieldLabel} mengandung karakter tidak valid.`);
  }
  if (value.length > max) {
    throw new ConvexError(`${fieldLabel} terlalu panjang (max ${max} karakter).`);
  }
  return value;
}

function cleanLongText(input: string | undefined, fieldLabel: string, max: number): string {
  const value = normalizePlainText(input ?? "", max);
  if (!value) throw new ConvexError(`${fieldLabel} wajib diisi.`);
  if (detectSuspiciousUserText(value).suspicious) {
    throw new ConvexError(`${fieldLabel} mengandung karakter tidak valid.`);
  }
  return value;
}

function normalizeRegionValue(value: string): string {
  return value.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}

function cleanRegion(input: string, fieldLabel: string): { label: string; normalized: string } {
  const label = cleanRequiredText(input, fieldLabel, REGION_MAX);
  return { label, normalized: normalizeRegionValue(label) };
}

function cleanOptionalRegion(
  input: string | undefined,
  fieldLabel: string,
): { label?: string; normalized?: string } {
  const label = cleanOptionalText(input, fieldLabel, REGION_MAX);
  if (!label) return {};
  return { label, normalized: normalizeRegionValue(label) };
}

function validatePlpUsername(value: string): string {
  const result = validateUsername(value);
  if (!result.ok) throw new ConvexError(result.error);
  if (result.value.length > USERNAME_MAX) {
    throw new ConvexError(`Username PLP terlalu panjang (max ${USERNAME_MAX} karakter).`);
  }
  return result.value;
}

function validateOptionalPlpUsername(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  if (!value.trim()) return undefined;
  return validatePlpUsername(value);
}

export function validateMlbbId(input: string): string {
  const value = cleanRequiredText(input, "Mobile Legends ID", ML_ID_MAX);
  if (!MLBB_ID_PATTERN.test(value)) {
    throw new ConvexError("Mobile Legends ID tidak valid.");
  }
  return value;
}

function cleanWhatsappNumber(input: string): string {
  const result = validateWhatsappNumber(input);
  if (!result.ok) throw new ConvexError(result.error);
  return result.value;
}

export function validateMlbbServer(input: string): string {
  const value = cleanRequiredText(input, "Server ID MLBB", SERVER_MAX);
  if (!MLBB_SERVER_PATTERN.test(value)) {
    throw new ConvexError("Server ID MLBB tidak valid.");
  }
  return value;
}

function validateOptionalMlbbServer(input: string | undefined): string | undefined {
  if (input === undefined) return undefined;
  if (!input.trim()) return undefined;
  return validateMlbbServer(input);
}

function validateMlbbInput(input: {
  mlbbId?: string;
  mlbbServerId?: string;
  mobileLegendId?: string;
  mlbbServer?: string;
}) {
  if (input.mlbbId !== undefined) {
    const mlbbId = validateMlbbId(input.mlbbId);
    const mlbbServerId = validateOptionalMlbbServer(
      input.mlbbServerId !== undefined ? input.mlbbServerId : input.mlbbServer,
    );
    return { mlbbId, mlbbServerId };
  }

  const legacyValue = input.mobileLegendId;
  if (legacyValue !== undefined) {
    const legacy = parseLegacyMlbbIdentity(legacyValue);
    if (legacy) {
      const suppliedServer = validateOptionalMlbbServer(
        input.mlbbServerId !== undefined ? input.mlbbServerId : input.mlbbServer,
      );
      if (suppliedServer && suppliedServer !== legacy.mlbbServerId) {
        throw new ConvexError("ID MLBB dan Server ID tidak cocok.");
      }
      return {
        mlbbId: legacy.mlbbId!,
        mlbbServerId: suppliedServer ?? legacy.mlbbServerId ?? undefined,
      };
    }

    return {
      mlbbId: validateMlbbId(legacyValue),
      mlbbServerId: validateOptionalMlbbServer(
        input.mlbbServerId !== undefined ? input.mlbbServerId : input.mlbbServer,
      ),
    };
  }

  return { mlbbId: validateMlbbId(""), mlbbServerId: undefined };
}

function validateRole(value: string, fieldLabel: "Main role" | "Secondary role"): ProfileRole {
  const role = value.trim();
  if (!isOneOf(role, PROFILE_ROLES)) {
    throw new ConvexError(`${fieldLabel} tidak valid.`);
  }
  return role;
}

function validateRank(value: string): ProfileRank {
  const rank = value.trim();
  if (!isOneOf(rank, PROFILE_RANKS)) throw new ConvexError("Rank tidak valid.");
  return rank;
}

export function isMythicRank(value: string | null | undefined): boolean {
  return (
    value === "Mythic" ||
    value === "Mythical Honor" ||
    value === "Mythical Glory" ||
    value === "Mythical Immortal"
  );
}

function validateRankStars(value: number | undefined, rank: ProfileRank): number | undefined {
  if (!isMythicRank(rank)) return undefined;
  if (value === undefined) return 0;
  if (!Number.isInteger(value) || value < 0 || value > 9999) {
    throw new ConvexError("Jumlah Bintang tidak valid.");
  }
  return value;
}

function validateRegistrationMode(value: string): RegistrationMode {
  const mode = value.trim();
  if (!isOneOf(mode, PROFILE_REGISTRATION_MODES)) {
    throw new ConvexError("Registration mode tidak valid.");
  }
  return mode;
}

function validateCommunityGroupOption(value: string): CommunityGroupOption {
  const option = value.trim();
  if (!isOneOf(option, COMMUNITY_GROUP_OPTIONS)) {
    throw new ConvexError("Status join grup komunitas tidak valid.");
  }
  return option;
}

export function validateNewApplicantEligibility(input: {
  maritalStatus?: string;
  eligibilityAttested?: boolean;
}): MaritalStatus {
  const status = input.maritalStatus?.trim();
  if (!status) throw new ConvexError("Status pernikahan wajib dipilih.");
  if (!isMaritalStatus(status)) throw new ConvexError("Status pernikahan tidak valid.");
  if (!isEligibleMaritalStatus(status)) {
    throw new ConvexError(
      "Pak Login Pak saat ini dikhususkan untuk bapak-bapak yang sudah menikah atau berstatus duda.",
    );
  }
  if (input.eligibilityAttested !== true) {
    throw new ConvexError("Pernyataan kelayakan wajib dicentang.");
  }
  return status;
}

function validateOptionalDiscoverySource(value: string | undefined): DiscoverySource | undefined {
  const source = value?.trim();
  if (!source) return undefined;
  if (!isDiscoverySource(source)) throw new ConvexError("Sumber kenal PLP tidak valid.");
  return source;
}

export function validateMemberStatus(value: string): MemberStatus {
  const status = value.trim();
  if (!isOneOf(status, MEMBER_STATUSES)) {
    throw new ConvexError("Status member tidak valid.");
  }
  return status;
}

function validateParticipationStatus(value: string): ParticipationStatus {
  const status = value.trim();
  if (!isOneOf(status, PROFILE_PARTICIPATION_STATUSES)) {
    throw new ConvexError("Status partisipasi tidak valid.");
  }
  return status;
}

export function assertDistinctRoles(mainRole?: string, secondaryRole?: string) {
  if (mainRole && secondaryRole && mainRole === secondaryRole) {
    throw new ConvexError("Secondary role harus beda dari main role.");
  }
}

export function validateCreateProfileInput(input: CreateProfileInput): ValidatedCreateProfileInput {
  const ingameNicknameDisplay = cleanRequiredText(
    input.ingameNickname,
    "Nickname in-game",
    NICKNAME_MAX,
  );
  const mainRole = validateRole(input.mainRole, "Main role");
  const secondaryRole = cleanOptionalText(input.secondaryRole, "Secondary role", NICKNAME_MAX);
  const validatedSecondaryRole = secondaryRole
    ? validateRole(secondaryRole, "Secondary role")
    : undefined;

  assertDistinctRoles(mainRole, validatedSecondaryRole);

  const currentRank = validateRank(input.currentRank);
  const province = cleanRegion(input.province, "Provinsi");
  const city = cleanRegion(input.cityOrRegency, "Kota/Kabupaten");
  const district = cleanOptionalRegion(input.district, "Kecamatan");
  if (!input.cultureConsent) {
    throw new ConvexError("Consent kultur PLP wajib dicentang.");
  }
  return {
    displayName: cleanRequiredText(input.displayName, "Nama panggilan", NAME_MAX),
    plpUsername: validateOptionalPlpUsername(input.plpUsername),
    discordUsername: cleanOptionalText(input.discordUsername, "Username Discord", SHORT_TEXT_MAX),
    whatsappName: cleanWhatsappNumber(input.whatsappName),
    ingameNickname: ingameNicknameDisplay.toLowerCase(),
    ingameNicknameDisplay,
    ...(() => {
      const mlbb = validateMlbbInput(input);
      return {
        mobileLegendId: mlbb.mlbbId,
        mlbbId: mlbb.mlbbId,
        mlbbServer: mlbb.mlbbServerId,
        mlbbServerId: mlbb.mlbbServerId,
      };
    })(),
    mainRole,
    secondaryRole: validatedSecondaryRole,
    currentRank,
    currentRankStars: validateRankStars(input.currentRankStars, currentRank),
    usualPlayTime: cleanOptionalText(input.usualPlayTime, "Jam main biasa", SHORT_TEXT_MAX),
    province: province.label,
    provinceNormalized: province.normalized,
    cityOrRegency: city.label,
    cityOrRegencyNormalized: city.normalized,
    district: district.label,
    districtNormalized: district.normalized,
    alreadyJoinedCommunityGroup: validateCommunityGroupOption(input.alreadyJoinedCommunityGroup),
    referralName: cleanOptionalText(input.referralName, "Nama referral", NAME_MAX),
    reasonToJoin: cleanLongText(input.reasonToJoin, "Alasan join", REASON_MAX),
    cultureConsent: true,
    registrationMode: validateRegistrationMode(input.registrationMode),
    avatar: cleanOptionalText(input.avatar, "Avatar", AVATAR_MAX),
    hasChildren: input.hasChildren,
    discoverySource: validateOptionalDiscoverySource(input.discoverySource),
  };
}

export function validateProfilePatch(input: ProfilePatchInput): ValidatedProfilePatch {
  const patch: ValidatedProfilePatch = {};

  if (input.displayName !== undefined) {
    patch.displayName = cleanRequiredText(input.displayName, "Nama panggilan", NAME_MAX);
  }
  if (input.plpUsername !== undefined) {
    patch.plpUsername = validateOptionalPlpUsername(input.plpUsername);
  }
  if (input.discordUsername !== undefined) {
    patch.discordUsername = cleanOptionalText(
      input.discordUsername,
      "Username Discord",
      SHORT_TEXT_MAX,
    );
  }
  if (input.whatsappName !== undefined) {
    patch.whatsappName = cleanWhatsappNumber(input.whatsappName);
  }
  if (input.ingameNickname !== undefined) {
    const display = cleanRequiredText(input.ingameNickname, "Nickname in-game", NICKNAME_MAX);
    patch.ingameNickname = display.toLowerCase();
    patch.ingameNicknameDisplay = display;
  }
  if (
    input.mobileLegendId !== undefined ||
    input.mlbbId !== undefined ||
    input.mlbbServer !== undefined ||
    input.mlbbServerId !== undefined
  ) {
    const hasId = input.mobileLegendId !== undefined || input.mlbbId !== undefined;
    if (hasId) {
      const mlbb = validateMlbbInput(input);
      patch.mobileLegendId = mlbb.mlbbId;
      patch.mlbbId = mlbb.mlbbId;
      patch.mlbbServer = mlbb.mlbbServerId;
      patch.mlbbServerId = mlbb.mlbbServerId;
    } else {
      const server = validateOptionalMlbbServer(
        input.mlbbServerId !== undefined ? input.mlbbServerId : input.mlbbServer,
      );
      patch.mlbbServer = server;
      patch.mlbbServerId = server;
    }
  }
  if (input.mainRole !== undefined) {
    patch.mainRole = validateRole(input.mainRole, "Main role");
  }
  if (input.secondaryRole !== undefined) {
    const secondaryRole = cleanOptionalText(input.secondaryRole, "Secondary role", NICKNAME_MAX);
    patch.secondaryRole = secondaryRole ? validateRole(secondaryRole, "Secondary role") : undefined;
  }
  if (input.currentRank !== undefined) {
    patch.currentRank = validateRank(input.currentRank);
  }
  if (input.currentRankStars !== undefined || input.currentRank !== undefined) {
    const rank = patch.currentRank;
    if (rank) {
      patch.currentRankStars = validateRankStars(input.currentRankStars, rank);
    } else if (input.currentRankStars !== undefined) {
      patch.currentRankStars = validateRankStars(input.currentRankStars, "Mythic");
    }
  }
  if (input.usualPlayTime !== undefined) {
    patch.usualPlayTime = cleanOptionalText(input.usualPlayTime, "Jam main biasa", SHORT_TEXT_MAX);
  }
  if (input.province !== undefined) {
    const province = cleanRegion(input.province, "Provinsi");
    patch.province = province.label;
    patch.provinceNormalized = province.normalized;
  }
  if (input.cityOrRegency !== undefined) {
    const city = cleanRegion(input.cityOrRegency, "Kota/Kabupaten");
    patch.cityOrRegency = city.label;
    patch.cityOrRegencyNormalized = city.normalized;
  }
  if (input.district !== undefined) {
    const district = cleanOptionalRegion(input.district, "Kecamatan");
    patch.district = district.label;
    patch.districtNormalized = district.normalized;
  }
  if (input.alreadyJoinedCommunityGroup !== undefined) {
    patch.alreadyJoinedCommunityGroup = validateCommunityGroupOption(
      input.alreadyJoinedCommunityGroup,
    );
  }
  if (input.referralName !== undefined) {
    patch.referralName = cleanOptionalText(input.referralName, "Nama referral", NAME_MAX);
  }
  if (input.reasonToJoin !== undefined) {
    patch.reasonToJoin = cleanLongText(input.reasonToJoin, "Alasan join", REASON_MAX);
  }
  if (input.cultureConsent !== undefined) {
    if (!input.cultureConsent) throw new ConvexError("Consent kultur PLP wajib dicentang.");
    patch.cultureConsent = true;
  }
  if (input.participationStatus !== undefined) {
    patch.participationStatus = validateParticipationStatus(input.participationStatus);
  }
  if (input.registrationMode !== undefined) {
    patch.registrationMode = validateRegistrationMode(input.registrationMode);
  }
  if (input.avatar !== undefined) {
    patch.avatar = cleanOptionalText(input.avatar, "Avatar", AVATAR_MAX);
  }

  assertDistinctRoles(patch.mainRole, patch.secondaryRole);

  return patch;
}
