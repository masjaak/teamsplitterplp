// Player display helpers — pure functions that decide how a player's
// identity and role are rendered across the public room page, the
// admin team result cards, and any roster-style UI.
//
// Why this exists as its own module:
// The display contract changed from "registration name primary,
// nickname secondary" to "nickname primary, name secondary" and the
// role display now favors the assigned role from Split Team over
// the form-input main/secondary roles. Encoding all of that in a
// pure function keeps the rendering JSX trivial and lets us
// regression-test the priority ladder without rendering React.

export type PlayerDisplayInput = {
  name: string;
  nickname: string;
  main_role: string;
  /** Optional — players may not have a secondary role. */
  secondary_role?: string | null;
  /** Set by Split Team. The player's final role in the generated team. */
  assigned_role?: string | null;
};

/**
 * Primary identity text. In-game nickname wins; falls back to
 * registration name; falls back to em-dash if neither is set.
 */
export function getDisplayName(p: PlayerDisplayInput): string {
  const nick = (p.nickname ?? "").trim();
  if (nick) return nick;
  const name = (p.name ?? "").trim();
  if (name) return name;
  return "—";
}

/**
 * The role badge shown on a roster row. Assigned role (set by Split
 * Team) wins, then form-input main, then secondary, then empty.
 *
 * Returns a single role label — never the legacy "Main / Secondary"
 * string. Once a player has been assigned a team, their secondary
 * role is no longer relevant for display.
 */
export function getDisplayRole(p: PlayerDisplayInput): string {
  const assigned = (p.assigned_role ?? "").trim();
  if (assigned) return assigned;
  const main = (p.main_role ?? "").trim();
  if (main) return main;
  const sec = (p.secondary_role ?? "").trim();
  if (sec) return sec;
  return "";
}

/**
 * Composes the secondary "Name · Role" line displayed under the
 * primary nickname. Skips empty halves so we never render "Name · "
 * or " · Role".
 *
 * If name === nickname (user typed the same in both fields) we drop
 * the name half — repeating the primary identity in the secondary
 * line is just visual noise.
 */
export function getDisplaySecondary(p: PlayerDisplayInput): string {
  const nick = (p.nickname ?? "").trim();
  const name = (p.name ?? "").trim();
  const role = getDisplayRole(p);
  const showName = name && name !== nick;
  const parts: string[] = [];
  if (showName) parts.push(name);
  if (role) parts.push(role);
  return parts.join(" · ");
}
