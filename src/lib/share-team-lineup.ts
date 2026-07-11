// Pure builder for the "Copy lineup" team-share text.
//
// Always emits the 5 canonical role rows in fixed order so the output
// reads as a clean lineup card when pasted into WhatsApp:
//
//   🔥 LINEUP <Team Name>
//
//   <Code> · <Room Title>
//
//   Roamer: <nickname>
//   Jungler: <nickname>
//   Midlaner: <nickname>
//   Goldlaner: <nickname>
//   Explaner: <nickname>
//
//   Match:
//   <Code> vs <OpponentCode>     // or 'Menunggu jadwal match dari admin'
//
//   Cek room:
//   <roomUrl>
//
// See `share-team-lineup.test.ts` for the documented role-priority
// ladder, name fallback ladder, and the regression cases.

import type { Player } from "./players";

const CANONICAL_ROLES = [
  "Roamer",
  "Jungler",
  "Midlaner",
  "Goldlaner",
  "Explaner",
] as const;

type CanonicalRole = (typeof CANONICAL_ROLES)[number];

export type TeamLineupShareOpts = {
  roomTitle: string;
  teamName: string;
  teamCode: string;
  /** Active players in the team. Up to 5 in normal flow. */
  players: Player[];
  /** Opponent team code, or null when the bracket isn't generated. */
  opponentCode: string | null;
  roomUrl: string;
};

function effectiveRole(p: Player): string {
  const a = (p.assigned_role ?? "").trim();
  if (a) return a;
  const m = (p.main_role ?? "").trim();
  if (m) return m;
  const s = (p.secondary_role ?? "").trim();
  if (s) return s;
  return "Flex";
}

function displayName(p: Player): string {
  const nick = (p.nickname ?? "").trim();
  if (nick) return nick;
  const name = (p.name ?? "").trim();
  if (name) return name;
  return "-";
}

function isCanonical(role: string): role is CanonicalRole {
  return (CANONICAL_ROLES as readonly string[]).includes(role);
}

export function buildTeamLineupShareText(opts: TeamLineupShareOpts): string {
  // Bucket players by their effective role, but only into the 5
  // canonical slots. Non-canonical buckets (e.g. 'Flex' fallback)
  // simply don't appear in the output — those slots just stay '-'.
  // Sort each bucket by created_at so output is deterministic when
  // multiple players land in the same role.
  const sorted = [...opts.players].sort((a, b) =>
    a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0,
  );
  const byRole = new Map<CanonicalRole, string[]>();
  for (const p of sorted) {
    const role = effectiveRole(p);
    if (!isCanonical(role)) continue;
    const arr = byRole.get(role) ?? [];
    arr.push(displayName(p));
    byRole.set(role, arr);
  }

  const matchLine = opts.opponentCode
    ? `${opts.teamCode} vs ${opts.opponentCode}`
    : "Menunggu jadwal match dari admin";

  const lines: string[] = [
    `🔥 LINEUP ${opts.teamName}`,
    "",
    `${opts.teamCode} · ${opts.roomTitle}`,
    "",
  ];
  for (const role of CANONICAL_ROLES) {
    const names = byRole.get(role);
    lines.push(
      `${role}: ${names && names.length > 0 ? names.join(", ") : "-"}`,
    );
  }
  lines.push("");
  lines.push("Match:");
  lines.push(matchLine);
  lines.push("");
  lines.push("Cek room:");
  lines.push(opts.roomUrl);
  return lines.join("\n").trimEnd();
}
