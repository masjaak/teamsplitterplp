// Hidden visual share card. Renders offscreen at 1080×1350
// (Instagram post / WhatsApp Status friendly) and is captured to PNG
// by html-to-image.
//
// IMPORTANT — render contract:
//   - The component is mounted briefly when the user clicks "Download
//     card", then unmounted after capture. Never sit in the DOM
//     permanently.
//   - All visuals are inline-styled so we don't depend on Tailwind
//     stylesheets being present at capture time.
//   - Logos are rendered as <img>; the consumer must wait for both
//     images to fire 'load' before triggering the export.

import type { BrandedTeam } from "@/lib/branded-teams";

export type PlayerShareCardData = {
  nickname: string;
  teamName: string;
  teamCode: string;
  finalRole: string;
  branded: BrandedTeam;
  /** Branded record for the opponent team. Null when no scheduled
   *  match yet (bracket not generated, or this team has no opponent
   *  in the current round). */
  opponentBranded: BrandedTeam | null;
  /** Opponent code or empty string. Convenience derived from
   *  opponentBranded but kept separate so the layout doesn't have to
   *  null-check inside JSX. */
  opponentCode: string | null;
  /** Short role-mapped quote (from getRoleQuote). */
  quote: string;
  roomTitle: string;
  /** Optional "Mood malam ini" — display-only. Empty / undefined
   *  hides the chip entirely. Never affects layout when absent. */
  mood?: string;
  /** Optional in-joke flavor line for known nicknames (Pablo Honey,
   *  El Jumawa, …). Resolved via `getSpecialPlayerFlavor`. Empty /
   *  null hides the section entirely. */
  specialFlavor?: string | null;
  /** Optional match-result snapshot (Phase 4). When present and
   *  status === 'finished' the card switches to Result Mode:
   *  shows WIN / LOSE + score, plus an MVP badge if isMvp. */
  matchResult?: {
    status: "none" | "pending" | "finished";
    result: "WIN" | "LOSE" | null;
    scoreLabel: string | null;
    isMvp: boolean;
  };
};

// Inline logo or a code-badge fallback. Used by both the main
// identity slot and the match-vs slots.
function LogoOrBadge({
  team,
  size,
  imgRef,
}: {
  team: BrandedTeam | null;
  size: number;
  imgRef?: React.RefObject<HTMLImageElement | null>;
}) {
  const hasLogo = !!team && !!team.logoSrc;
  if (!team || !hasLogo) {
    return (
      <div
        style={{
          width: size,
          height: size,
          borderRadius: "50%",
          backgroundColor: team?.accent ?? "#7a7d85",
          color: "#ffffff",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontWeight: 800,
          fontSize: Math.round(size * 0.32),
          letterSpacing: "0.02em",
          flexShrink: 0,
        }}
      >
        {team?.code ?? "?"}
      </div>
    );
  }
  return (
    <img
      ref={imgRef}
      src={team.logoSrc}
      alt=""
      width={size}
      height={size}
      crossOrigin="anonymous"
      style={{
        width: size,
        height: size,
        objectFit: "contain",
        display: "block",
        flexShrink: 0,
      }}
    />
  );
}

export function PlayerShareCard({
  data,
  imgRef,
  logoRef,
  opponentLogoRef,
}: {
  data: PlayerShareCardData;
  /** Outer ref so the consumer can pass the node into html-to-image. */
  imgRef: React.RefObject<HTMLDivElement | null>;
  /** Main team logo <img> ref so the consumer can await its 'load'. */
  logoRef: React.RefObject<HTMLImageElement | null>;
  /** Opponent logo <img> ref. May be unused if no opponent logo. */
  opponentLogoRef?: React.RefObject<HTMLImageElement | null>;
}) {
  const accent = data.branded.accent || "#5b5e66";
  const hasOpponent = !!data.opponentBranded && !!data.opponentCode;

  return (
    <div
      ref={imgRef}
      style={{
        width: 1080,
        height: 1350,
        backgroundColor: "#e6e6e2",
        padding: 56,
        boxSizing: "border-box",
        fontFamily: "Inter, system-ui, -apple-system, sans-serif",
        color: "#0e0e12",
        position: "relative",
      }}
    >
      {/* Raised inner panel.
       *
       * Layout: 5 blocks distributed via 'justifyContent: space-between'
       * so the canvas height drives the rhythm — no manual flex-1
       * spacer that collapses into an empty void.
       *   1. Branding
       *   2. Identity (logo + nickname + team name + role pill)
       *   3. Match HERO (220px logos + big VS + caption)
       *   4. Mission (accent-rail quote)
       *   5. Footer (room title + caption + CTA)
       *
       * The match block is intentionally the visual focal point of
       * the lower half. */}
      <div
        style={{
          width: "100%",
          height: "100%",
          backgroundColor: "#fafaf7",
          border: "1px solid rgba(15,23,42,0.07)",
          borderRadius: 44,
          boxShadow:
            "inset 0 1px 0 rgba(255,255,255,0.9), 0 1px 2px rgba(15,23,42,0.04), 0 16px 32px rgba(15,23,42,0.07), 0 44px 84px rgba(15,23,42,0.12)",
          padding: 52,
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        {/* TOP BRANDING */}
        <div>
          <div
            style={{
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: "0.22em",
              textTransform: "uppercase",
              color: "#5b5e66",
            }}
          >
            Pak Login Pak
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              gap: 14,
              marginTop: 4,
            }}
          >
            <div
              style={{
                fontSize: 18,
                fontWeight: 600,
                letterSpacing: "0.18em",
                textTransform: "uppercase",
                color: "#7a7d85",
              }}
            >
              Team Splitter
            </div>
            <div
              style={{
                flex: 1,
                height: 1,
                backgroundColor: "rgba(15,23,42,0.08)",
              }}
            />
            <div
              style={{
                fontSize: 16,
                fontWeight: 700,
                letterSpacing: "0.18em",
                textTransform: "uppercase",
                color: accent,
              }}
            >
              Player Card
            </div>
          </div>
        </div>

        {/* MAIN IDENTITY — compacted slightly so the match block can
         * dominate the lower half. */}
        <div
          style={{
            display: "flex",
            gap: 32,
            alignItems: "center",
            paddingBottom: 24,
            borderBottom: "1px solid rgba(15,23,42,0.07)",
          }}
        >
          <LogoOrBadge team={data.branded} size={200} imgRef={logoRef} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                fontSize: 56,
                fontWeight: 800,
                letterSpacing: "-0.02em",
                lineHeight: 1.04,
                wordBreak: "break-word",
              }}
            >
              {data.nickname}
            </div>
            <div
              style={{
                marginTop: 10,
                fontSize: 24,
                fontWeight: 600,
                color: "#5b5e66",
                lineHeight: 1.2,
                wordBreak: "break-word",
              }}
            >
              {data.teamName}
            </div>
            <div style={{ marginTop: 12 }}>
              <span
                style={{
                  display: "inline-block",
                  padding: "6px 16px",
                  borderRadius: 999,
                  border: `1.5px solid ${accent}`,
                  backgroundColor: "#ffffff",
                  color: "#0e0e12",
                  fontSize: 20,
                  fontWeight: 700,
                  letterSpacing: "0.02em",
                }}
              >
                {data.finalRole}
              </span>
            </div>
          </div>
        </div>

        {/* MATCH HERO — the main focal point of the lower half.
         * 220px logos + 60px 'VS' so the matchup dominates instead
         * of feeling decorative. */}
        <div>
          <div
            style={{
              fontSize: 18,
              fontWeight: 700,
              letterSpacing: "0.22em",
              textTransform: "uppercase",
              color: "#7a7d85",
              textAlign: "center",
            }}
          >
            Match
          </div>
          {hasOpponent ? (
            <>
              <div
                style={{
                  marginTop: 22,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 24,
                }}
              >
                <div
                  style={{
                    flex: 1,
                    display: "flex",
                    justifyContent: "center",
                  }}
                >
                  <LogoOrBadge team={data.branded} size={220} />
                </div>
                <div
                  style={{
                    fontSize: 60,
                    fontWeight: 900,
                    letterSpacing: "0.18em",
                    textTransform: "uppercase",
                    color: "#0e0e12",
                  }}
                >
                  vs
                </div>
                <div
                  style={{
                    flex: 1,
                    display: "flex",
                    justifyContent: "center",
                  }}
                >
                  <LogoOrBadge
                    team={data.opponentBranded}
                    size={220}
                    imgRef={opponentLogoRef}
                  />
                </div>
              </div>
              <div
                style={{
                  marginTop: 18,
                  textAlign: "center",
                  fontSize: 30,
                  fontWeight: 800,
                  letterSpacing: "0.08em",
                  color: "#0e0e12",
                }}
              >
                {data.teamCode} vs {data.opponentCode}
              </div>
            </>
          ) : (
            <div
              style={{
                marginTop: 24,
                fontSize: 28,
                fontWeight: 600,
                color: "#5b5e66",
                textAlign: "center",
                paddingTop: 60,
                paddingBottom: 60,
              }}
            >
              Menunggu jadwal match dari admin
            </div>
          )}
        </div>

        {/* MOOD + CATATAN MALAM INI — optional flavor sections.
         * Render only when present so the layout stays clean for
         * the 99% case (no mood, no special flavor → nothing here).
         * Sits between the match hero and the result/quote section
         * so it never competes with WIN/LOSE/MVP for prominence. */}
        {(data.mood || data.specialFlavor) && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 14,
            }}
          >
            {data.mood && (
              <div
                style={{
                  paddingLeft: 18,
                  borderLeft: `3px solid ${accent}`,
                }}
              >
                <div
                  style={{
                    fontSize: 14,
                    fontWeight: 700,
                    letterSpacing: "0.22em",
                    textTransform: "uppercase",
                    color: "#7a7d85",
                  }}
                >
                  Mood
                </div>
                <div
                  style={{
                    marginTop: 4,
                    fontSize: 22,
                    fontWeight: 600,
                    color: "#0e0e12",
                    lineHeight: 1.3,
                    wordBreak: "break-word",
                  }}
                >
                  {data.mood}
                </div>
              </div>
            )}
            {data.specialFlavor && (
              <div
                style={{
                  paddingLeft: 18,
                  borderLeft: `3px solid ${accent}`,
                }}
              >
                <div
                  style={{
                    fontSize: 14,
                    fontWeight: 700,
                    letterSpacing: "0.22em",
                    textTransform: "uppercase",
                    color: "#7a7d85",
                  }}
                >
                  Catatan Malam Ini
                </div>
                <div
                  style={{
                    marginTop: 4,
                    fontSize: 20,
                    fontWeight: 500,
                    fontStyle: "italic",
                    color: "#0e0e12",
                    lineHeight: 1.3,
                    wordBreak: "break-word",
                  }}
                >
                  {data.specialFlavor}
                </div>
              </div>
            )}
          </div>
        )}

        {/* PHASE 4: Conditional result/quote section.
         *
         * When matchResult.status === 'finished', show HASIL MATCH
         * with WIN/LOSE pill, score, optional MVP badge, and the
         * quote demoted to a small supporting line.
         *
         * Otherwise (pending / none / unset), render the original
         * MISI MALAM INI block — visually identical to the pre-
         * Phase-4 card.
         *
         * Cadangan / Batal / No-show players already resolve to
         * status='none' in the deriver — they never see the result
         * section. */}
        {data.matchResult && data.matchResult.status === "finished" ? (
          <div
            style={{
              paddingLeft: 18,
              borderLeft: `3px solid ${
                data.matchResult.result === "WIN" ? "#10b981" : accent
              }`,
            }}
          >
            <div
              style={{
                fontSize: 16,
                fontWeight: 700,
                letterSpacing: "0.22em",
                textTransform: "uppercase",
                color: "#7a7d85",
              }}
            >
              Hasil Match
            </div>
            <div
              style={{
                marginTop: 10,
                display: "flex",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 14,
              }}
            >
              {/* WIN / LOSE pill — green for WIN, neutral grey for
               * LOSE so the card never feels punitive. */}
              {data.matchResult.result && (
                <span
                  style={{
                    display: "inline-block",
                    padding: "6px 16px",
                    borderRadius: 999,
                    border: `1.5px solid ${
                      data.matchResult.result === "WIN"
                        ? "#10b981"
                        : "rgba(15,23,42,0.18)"
                    }`,
                    backgroundColor:
                      data.matchResult.result === "WIN"
                        ? "rgba(16,185,129,0.12)"
                        : "rgba(15,23,42,0.04)",
                    color:
                      data.matchResult.result === "WIN"
                        ? "#0c7257"
                        : "#5b5e66",
                    fontSize: 26,
                    fontWeight: 800,
                    letterSpacing: "0.06em",
                  }}
                >
                  {data.matchResult.result}
                </span>
              )}
              {/* Score from player perspective, e.g. RM 2 - 1 SL */}
              {data.matchResult.scoreLabel && (
                <span
                  style={{
                    fontSize: 28,
                    fontWeight: 800,
                    letterSpacing: "0.04em",
                    color: "#0e0e12",
                  }}
                >
                  {data.matchResult.scoreLabel}
                </span>
              )}
              {/* MVP — only when this player IS the MVP. Soft gold,
               * star prefix, intentionally compact so the card
               * doesn't read as cluttered. */}
              {data.matchResult.isMvp && (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "6px 14px",
                    borderRadius: 999,
                    border: "1.5px solid rgba(202,158,51,0.5)",
                    backgroundColor: "rgba(252,233,175,0.5)",
                    color: "#7c5a16",
                    fontSize: 22,
                    fontWeight: 800,
                    letterSpacing: "0.06em",
                  }}
                >
                  ★ MVP
                </span>
              )}
            </div>
            {/* Quote demoted to small supporting line under the result. */}
            {data.quote && (
              <div
                style={{
                  marginTop: 14,
                  fontSize: 18,
                  fontWeight: 500,
                  fontStyle: "italic",
                  color: "#5b5e66",
                  lineHeight: 1.3,
                  wordBreak: "break-word",
                }}
              >
                “{data.quote}”
              </div>
            )}
          </div>
        ) : (
          <div
            style={{
              paddingLeft: 18,
              borderLeft: `3px solid ${accent}`,
            }}
          >
            <div
              style={{
                fontSize: 16,
                fontWeight: 700,
                letterSpacing: "0.22em",
                textTransform: "uppercase",
                color: "#7a7d85",
              }}
            >
              Misi Malam Ini
            </div>
            <div
              style={{
                marginTop: 8,
                fontSize: 24,
                fontWeight: 500,
                fontStyle: "italic",
                color: "#0e0e12",
                lineHeight: 1.3,
                wordBreak: "break-word",
              }}
            >
              “{data.quote}”
            </div>
          </div>
        )}

        {/* FOOTER — naturally anchored at the bottom of the panel via
         * justifyContent: space-between. No marginTop: auto needed. */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            borderTop: "1px solid rgba(15,23,42,0.08)",
            paddingTop: 18,
            gap: 16,
          }}
        >
          <div style={{ minWidth: 0, maxWidth: "65%" }}>
            <div
              style={{
                fontSize: 18,
                fontWeight: 800,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: "#0e0e12",
                wordBreak: "break-word",
              }}
            >
              {data.roomTitle}
            </div>
            <div
              style={{
                marginTop: 4,
                fontSize: 14,
                fontWeight: 600,
                letterSpacing: "0.04em",
                color: "#7a7d85",
              }}
            >
              {hasOpponent
                ? `${data.teamCode} vs ${data.opponentCode}`
                : "Pak Login Pak Community Tool"}
            </div>
          </div>
          <div
            style={{
              fontSize: 14,
              fontWeight: 700,
              color: "#5b5e66",
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              textAlign: "right",
            }}
          >
            Cek roster di link room
          </div>
        </div>
      </div>
    </div>
  );
}
