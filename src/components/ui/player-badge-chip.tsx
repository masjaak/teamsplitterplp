import { Crown } from "lucide-react";
import { getPlayerBadges, BADGE_STYLE } from "@/lib/player-badges";

/**
 * Inline achievement badge(s) for a player, resolved by nickname.
 * Renders nothing when the player has no badges, so it's safe to drop
 * next to any nickname display.
 */
export function PlayerBadgeChip({
  nickname,
  size = "sm",
}: {
  nickname: string | undefined | null;
  size?: "xs" | "sm";
}) {
  const badges = getPlayerBadges(nickname);
  if (badges.length === 0) return null;
  const pad = size === "xs" ? "px-1.5 py-0.5 text-[9px]" : "px-2 py-0.5 text-[10px]";
  return (
    <span className="inline-flex flex-wrap items-center gap-1 align-middle">
      {badges.map((b) => (
        <span
          key={b.label}
          title={`${BADGE_STYLE[b.tier].label} — ${b.label}`}
          className={
            "inline-flex items-center gap-0.5 rounded-full font-semibold tracking-wide uppercase " +
            pad +
            " " +
            BADGE_STYLE[b.tier].chip
          }
        >
          <Crown className="h-2.5 w-2.5" />
          {b.label}
        </span>
      ))}
    </span>
  );
}
