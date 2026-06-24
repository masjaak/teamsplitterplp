export type ManualRoomPlayerIdentity = {
  profileId?: string | null;
  memberRowId?: string | null;
  mlbbId?: string | null;
  nickname?: string | null;
};

export type ManualRoomPlayerAddDecision =
  | { state: "allowed" }
  | { state: "override_allowed"; reason: string }
  | { state: "duplicate"; reason: string }
  | { state: "quota_full"; reason: string };

export function normalizeManualPlayerKey(input: string | null | undefined): string {
  const value = String(input ?? "")
    .trim()
    .toLowerCase();
  if (!value) return "";
  const digits = value.replace(/\D/g, "");
  return digits.length >= 4 ? digits : value;
}

function sameKey(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = normalizeManualPlayerKey(a);
  const right = normalizeManualPlayerKey(b);
  return Boolean(left && right && left === right);
}

function hasDuplicate(
  candidate: ManualRoomPlayerIdentity,
  existingPlayers: ManualRoomPlayerIdentity[],
): boolean {
  return existingPlayers.some((player) => {
    if (candidate.profileId && player.profileId === candidate.profileId) return true;
    if (candidate.memberRowId && player.memberRowId === candidate.memberRowId) return true;
    if (sameKey(candidate.mlbbId, player.mlbbId)) return true;
    return sameKey(candidate.nickname, player.nickname);
  });
}

export function evaluateManualRoomPlayerAdd(input: {
  candidate: ManualRoomPlayerIdentity;
  existingPlayers: ManualRoomPlayerIdentity[];
  validCount: number;
  maxPlayers: number;
  allowQuotaOverride: boolean;
}): ManualRoomPlayerAddDecision {
  if (hasDuplicate(input.candidate, input.existingPlayers)) {
    return { state: "duplicate", reason: "Player ini sudah ada di room ini." };
  }

  if (input.validCount >= input.maxPlayers) {
    if (!input.allowQuotaOverride) {
      return { state: "quota_full", reason: "Kuota room sudah penuh." };
    }
    return {
      state: "override_allowed",
      reason: "Admin override: player ditambahkan melebihi kuota.",
    };
  }

  return { state: "allowed" };
}
