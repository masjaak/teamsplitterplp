// "Share My Team" pure helpers.
//
// Used by the submitted-confirmation card on the public room page when
// the user has been assigned an active team (HasTeam state). Generates
// a WhatsApp-friendly multi-line text the user can copy from the
// "Share team gue" button.
//
// All helpers are pure — no DOM, no clipboard, no side effects. The
// caller wires the resulting string into navigator.clipboard.writeText.
//
// See `share-team.test.ts` for the documented input shape, fallback
// ladders, and the role-quote table.

const ROLE_QUOTES: Record<string, string> = {
  Roamer: "Buka map, bukan buka masalah.",
  Jungler: "Objektif aman, retri jangan meleset.",
  Midlaner: "Rotasi dulu, ego nanti.",
  Goldlaner: "Farming rapi, war siap jadi damage dealer.",
  Explaner: "Kuat di lane, kuat juga cicilan.",
  Flex: "Siap isi role, siap disalahin juga.",
};

/** Quote per role. Unknown / empty / non-canonical → Flex quote. */
export function getRoleQuote(role: string): string {
  if (!role) return ROLE_QUOTES.Flex;
  // Canonical capitalization: 'Midlaner' from 'midlaner', 'MIDLANER', etc.
  const key = role.charAt(0).toUpperCase() + role.slice(1).toLowerCase();
  return ROLE_QUOTES[key] ?? ROLE_QUOTES.Flex;
}

export type ShareTeamOpts = {
  nickname: string;
  teamName: string;
  teamCode: string;
  /** Final role; pass "" if you want the Flex fallback. */
  role: string;
  /** Opponent team code, or null when the bracket isn't generated yet. */
  opponentCode: string | null;
  roomUrl: string;
  /** Optional pre-resolved quote. When provided, takes precedence
   *  over the role-based default — used by the room route so the
   *  copy-text and the downloadable card always show the same line. */
  quote?: string;
};

/**
 * Build the WhatsApp-friendly share text. Format mirrors the user's
 * spec exactly so the result reads cleanly when pasted into a chat.
 */
export function buildShareText(opts: ShareTeamOpts): string {
  const role = opts.role && opts.role.trim() ? opts.role : "Flex";
  const matchLine = opts.opponentCode
    ? `${opts.teamCode} vs ${opts.opponentCode}`
    : "Menunggu jadwal match dari admin";
  const quote =
    opts.quote && opts.quote.trim() ? opts.quote : getRoleQuote(role);
  const lines = [
    "🔥 TEAM GUE MALAM INI",
    "",
    opts.nickname,
    `Team: ${opts.teamName} (${opts.teamCode})`,
    `Role: ${role}`,
    "",
    "Match:",
    matchLine,
    "",
    "Misi malam ini:",
    quote,
    "",
    "Cek roster:",
    opts.roomUrl,
  ];
  return lines.join("\n").trimEnd();
}
