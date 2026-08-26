type ProfileDisplayInput = {
  whatsappName?: string | null;
  ingameNickname?: string | null;
  ingameNicknameDisplay?: string | null;
  mobileLegendId?: string | null;
  mainRole?: string | null;
  secondaryRole?: string | null;
  currentRank?: string | null;
};

type LinkedMemberRowInput = {
  mlbbNickname: string | null;
  mlbbId: string | null;
  role: string | null;
  rank: string | null;
};

export type ProfileMemberDisplay = {
  whatsappName: string;
  nickname: string;
  mlbbId: string;
  role: string;
  rank: string;
  linkedBadge: string | null;
};

function firstText(...values: Array<string | null | undefined>): string | null {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return null;
}

export function buildProfileMemberDisplay({
  profile,
  linkedRow,
}: {
  profile: ProfileDisplayInput;
  linkedRow: LinkedMemberRowInput | null;
}): ProfileMemberDisplay {
  const primaryRole = firstText(profile.mainRole);
  const secondaryRole = firstText(profile.secondaryRole);
  const roleFromProfile =
    primaryRole && secondaryRole ? `${primaryRole} · ${secondaryRole}` : primaryRole;
  const linkedMlbbId = firstText(linkedRow?.mlbbId);

  return {
    whatsappName: firstText(profile.whatsappName) ?? "-",
    nickname:
      firstText(profile.ingameNicknameDisplay, profile.ingameNickname, linkedRow?.mlbbNickname) ??
      "-",
    mlbbId: linkedMlbbId ?? firstText(profile.mobileLegendId) ?? "-",
    role: roleFromProfile ?? firstText(linkedRow?.role) ?? "-",
    rank: firstText(profile.currentRank, linkedRow?.rank) ?? "-",
    linkedBadge: linkedRow
      ? linkedMlbbId
        ? "Tersambung via ID MLBB"
        : "Tersambung Database Member"
      : null,
  };
}
