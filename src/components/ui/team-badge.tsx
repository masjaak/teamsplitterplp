// TeamBadge — small reusable identity chip used wherever a team appears.
//
// Rendering rules (per the user's spec):
//   - Logo PNG ships with transparent bg → render with object-contain on
//     a transparent surface. NO white box, NO accent disc behind it.
//   - On image load failure (or for unknown / non-branded names), fall
//     back to an accent-colored circle with 2-letter initials.
//
// Three sizes match the spec:
//   sm  24px   list rows, daftar player team label
//   md  36px   match rows, mid-density UI
//   lg  48px   admin team cards, expanded roster

import { useState } from "react";
import {
  type BrandedTeam,
  type TeamIdentity,
  findBrandedTeamByName,
  getBrandedTeam,
} from "@/lib/branded-teams";

type TeamInput = BrandedTeam | TeamIdentity | string | number;

type Size = "sm" | "md" | "lg" | "xl";

const SIZE = {
  sm: { disc: 24, font: 9, label: "text-xs" },
  md: { disc: 36, font: 12, label: "text-sm" },
  lg: { disc: 48, font: 16, label: "text-base" },
  // xl is used by the personalized confirmation card (HasTeam state).
  // 80px reads as a hero-level identity asset without dominating the
  // card on 360px mobile.
  xl: { disc: 80, font: 24, label: "text-lg" },
} as const;

function cn(...c: Array<string | undefined | false | null>): string {
  return c.filter(Boolean).join(" ");
}

function normalizeTeam(team: TeamInput): BrandedTeam {
  if (typeof team === "object") {
    if ("index" in team) return team;
    return { ...team, index: 0, slug: team.key, logoFile: "" };
  }
  return typeof team === "string" ? findBrandedTeamByName(team) : getBrandedTeam(team);
}

function TeamLogoInner({ team, size }: { team: BrandedTeam; size: Size }) {
  // imgFailed defaults true when no logoSrc (synthesized "unknown team")
  // so the initials fallback shows immediately without a 404 round-trip.
  const [imgFailed, setImgFailed] = useState(team.logoSrc === "");
  const dim = SIZE[size].disc;
  const fontSize = SIZE[size].font;

  if (imgFailed) {
    return (
      <span
        aria-hidden
        className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
        style={{
          width: dim,
          height: dim,
          fontSize,
          backgroundColor: team.accent,
        }}
      >
        {team.code}
      </span>
    );
  }
  return (
    <img
      src={team.logoSrc}
      alt={`Logo ${team.name}`}
      width={dim}
      height={dim}
      onError={() => setImgFailed(true)}
      className="shrink-0 object-contain"
      style={{ width: dim, height: dim }}
      loading="lazy"
      decoding="async"
    />
  );
}

/**
 * Just the logo (or initials fallback). Used when the consumer wants
 * to compose its own layout — e.g. compact match cards that render
 * `code` as primary text with the full name as secondary text.
 */
export function TeamLogo({ team, size = "sm" }: { team: TeamInput; size?: Size }) {
  const branded = normalizeTeam(team);
  return <TeamLogoInner key={`${branded.key}:${branded.logoSrc}`} team={branded} size={size} />;
}

/**
 * Inline badge — logo + name. Used in lists, rows, headers wherever a
 * team identity needs to appear next to other content.
 */
export function TeamBadge({
  team,
  size = "sm",
  className,
  showName = true,
}: {
  /** Pass a BrandedTeam, a team name, or a 1-based team index. */
  team: TeamInput;
  size?: Size;
  className?: string;
  showName?: boolean;
}) {
  const branded = normalizeTeam(team);
  return (
    <span
      className={cn("inline-flex items-center gap-2 align-middle", SIZE[size].label, className)}
    >
      <TeamLogoInner key={`${branded.key}:${branded.logoSrc}`} team={branded} size={size} />
      {showName && (
        <span className="font-semibold" style={{ color: "var(--ink)" }}>
          {branded.name}
        </span>
      )}
    </span>
  );
}

/**
 * Compact stack: logo on the left, short code on top, full name as
 * secondary text below. Used in collapsed match cards where the row
 * needs to stay narrow on mobile.
 *
 *   [logo]  CS
 *           Cicilan Savage
 */
export function TeamCodeStack({
  team,
  size = "md",
  align = "left",
}: {
  team: TeamInput;
  size?: Size;
  align?: "left" | "right";
}) {
  const branded = normalizeTeam(team);
  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-2",
        align === "right" && "flex-row-reverse",
      )}
    >
      <TeamLogoInner key={`${branded.key}:${branded.logoSrc}`} team={branded} size={size} />
      <span className={cn("min-w-0 leading-tight", align === "right" ? "text-right" : "text-left")}>
        <span className="block text-base font-bold tracking-tight" style={{ color: "var(--ink)" }}>
          {branded.code}
        </span>
        <span className="block truncate text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
          {branded.name}
        </span>
      </span>
    </span>
  );
}
