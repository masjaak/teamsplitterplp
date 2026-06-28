import { ConvexError } from "convex/values";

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

const NICKNAME_MAX = 32;
const NAME_MAX = 80;
const ML_ID_MAX = 32;
const AVATAR_MAX = 2048;
const MLBB_ID_PATTERN = /^\d{4,16}(?:\s*(?:\(\s*(?:server\s*)?\d{1,6}\s*\)|-\s*\d{1,6}))?$/i;

type ProfileRole = (typeof PROFILE_ROLES)[number];
type ProfileRank = (typeof PROFILE_RANKS)[number];
type ParticipationStatus = (typeof PROFILE_PARTICIPATION_STATUSES)[number];
type RegistrationMode = (typeof PROFILE_REGISTRATION_MODES)[number];

export type CreateProfileInput = {
  whatsappName: string;
  ingameNickname: string;
  mobileLegendId: string;
  mainRole: string;
  secondaryRole?: string;
  currentRank: string;
  currentRankStars?: number;
  registrationMode: string;
  avatar?: string;
};

export type ValidatedCreateProfileInput = {
  whatsappName: string;
  ingameNickname: string;
  ingameNicknameDisplay: string;
  mobileLegendId: string;
  mainRole: ProfileRole;
  secondaryRole?: ProfileRole;
  currentRank: ProfileRank;
  currentRankStars?: number;
  registrationMode: RegistrationMode;
  avatar?: string;
};

export type ProfilePatchInput = {
  whatsappName?: string;
  ingameNickname?: string;
  mobileLegendId?: string;
  mainRole?: string;
  secondaryRole?: string;
  currentRank?: string;
  currentRankStars?: number;
  participationStatus?: string;
  registrationMode?: string;
  avatar?: string;
};

export type ValidatedProfilePatch = {
  whatsappName?: string;
  ingameNickname?: string;
  ingameNicknameDisplay?: string;
  mobileLegendId?: string;
  mainRole?: ProfileRole;
  secondaryRole?: ProfileRole;
  currentRank?: ProfileRank;
  currentRankStars?: number;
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
  if (value.length > max) {
    throw new ConvexError(`${fieldLabel} terlalu panjang (max ${max} karakter).`);
  }
  return value;
}

export function validateMlbbId(input: string): string {
  const value = cleanRequiredText(input, "Mobile Legends ID", ML_ID_MAX);
  if (!MLBB_ID_PATTERN.test(value)) {
    throw new ConvexError("Mobile Legends ID tidak valid.");
  }
  return value;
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
  return {
    whatsappName: cleanRequiredText(input.whatsappName, "Nama WhatsApp", NAME_MAX),
    ingameNickname: ingameNicknameDisplay.toLowerCase(),
    ingameNicknameDisplay,
    mobileLegendId: validateMlbbId(input.mobileLegendId),
    mainRole,
    secondaryRole: validatedSecondaryRole,
    currentRank,
    currentRankStars: validateRankStars(input.currentRankStars, currentRank),
    registrationMode: validateRegistrationMode(input.registrationMode),
    avatar: cleanOptionalText(input.avatar, "Avatar", AVATAR_MAX),
  };
}

export function validateProfilePatch(input: ProfilePatchInput): ValidatedProfilePatch {
  const patch: ValidatedProfilePatch = {};

  if (input.whatsappName !== undefined) {
    patch.whatsappName = cleanRequiredText(input.whatsappName, "Nama WhatsApp", NAME_MAX);
  }
  if (input.ingameNickname !== undefined) {
    const display = cleanRequiredText(input.ingameNickname, "Nickname in-game", NICKNAME_MAX);
    patch.ingameNickname = display.toLowerCase();
    patch.ingameNicknameDisplay = display;
  }
  if (input.mobileLegendId !== undefined) {
    patch.mobileLegendId = validateMlbbId(input.mobileLegendId);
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
