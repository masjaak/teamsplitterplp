// TeamBadge — small reusable identity chip used wherever a team appears:
// admin "Hasil Split Team" rows, public bracket cards, public roster
// expansion, player list "team" column.
//
// Three sizes (sm / md / lg) keep visual weight consistent across the app.
//
// Logo image is loaded from BrandedTeam.logoSrc; if the image is missing
// (404 or `logoSrc === ""` for unknown teams) the disc gracefully shows
// the team's initials on its accent color instead.

import { useState } from "react";
import {
  type BrandedTeam,
  findBrandedTeamByName,
  getBrandedTeam,
} from "@/lib/branded-teams";

type Size = "sm" | "md" | "lg";

const SIZE = {
  sm: { disc: 22, font: 9, label: "text-xs" },
  md: { disc: 32, font: 11, label: "text-sm" },
  lg: { disc: 44, font: 14, label: "text-base" },
} as const;

function cn(...c: Array<string | undefined | false | null>): string {
  return c.filter(Boolean).join(" ");
}

function TeamLogoDisc({ team, size }: { team: BrandedTeam; size: Size }) {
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
        {team.initials}
      </span>
    );
  }
  return (
    <img
      src={team.logoSrc}
      alt=""
      width={dim}
      height={dim}
      onError={() => setImgFailed(true)}
      className="shrink-0 rounded-full object-cover"
      style={{ width: dim, height: dim, backgroundColor: team.accent }}
    />
  );
}

/**
 * Inline badge — icon + name. Used in lists and rows where the team
 * appears next to other content.
 */
export function TeamBadge({
  team,
  size = "sm",
  className,
  showName = true,
}: {
  /** Pass either a BrandedTeam, a team name, or an index. */
  team: BrandedTeam | string | number;
  size?: Size;
  className?: string;
  showName?: boolean;
}) {
  const branded =
    typeof team === "string"
      ? findBrandedTeamByName(team)
      : typeof team === "number"
        ? getBrandedTeam(team)
        : team;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 align-middle",
        SIZE[size].label,
        className,
      )}
    >
      <TeamLogoDisc team={branded} size={size} />
      {showName && (
        <span className="font-semibold" style={{ color: "var(--ink)" }}>
          {branded.name}
        </span>
      )}
    </span>
  );
}
