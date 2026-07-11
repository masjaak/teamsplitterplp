// Preferred display name for member greetings (Home, etc.).
//
// Preserves the user's original casing — NEVER lowercases, NEVER
// fabricates casing with capitalize() (nicknames like "HumbleGod",
// "n.1.c.S", "DaddyMissWar" have intentional casing).
//
// Priority:
//   1. profile.ingameNicknameDisplay  (original casing — preferred)
//   2. profile.ingameNickname         (legacy lowercased fallback)
//   3. user.fullName
//   4. user.firstName
//   5. user.username
//   6. email local-part
//   7. "Pak"
//
// Pure — no I/O. Callers pass already-loaded profile + Clerk user.

export type DisplayNameProfile =
  | {
      ingameNicknameDisplay?: string | null;
      ingameNickname?: string | null;
    }
  | null
  | undefined;

export type DisplayNameUser =
  | {
      fullName?: string | null;
      firstName?: string | null;
      username?: string | null;
      email?: string | null;
    }
  | null
  | undefined;

function clean(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function getPreferredMemberDisplayName(input: {
  profile?: DisplayNameProfile;
  user?: DisplayNameUser;
}): string {
  const { profile, user } = input;

  const emailPrefix = (() => {
    const email = clean(user?.email);
    if (!email) return null;
    const local = email.split("@")[0];
    return clean(local);
  })();

  return (
    clean(profile?.ingameNicknameDisplay) ??
    clean(profile?.ingameNickname) ??
    clean(user?.fullName) ??
    clean(user?.firstName) ??
    clean(user?.username) ??
    emailPrefix ??
    "Pak"
  );
}
