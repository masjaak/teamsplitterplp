// Hidden visual share card. Renders offscreen at 1080×1350 (Instagram
// post / WhatsApp Status friendly) and is captured to PNG by
// html-to-image.
//
// IMPORTANT — render contract:
//   - The component is mounted briefly when the user clicks "Download
//     card", then unmounted after capture. Never sit in the DOM
//     permanently.
//   - All visuals are inline-styled so we don't depend on Tailwind
//     stylesheets being present at capture time. (html-to-image
//     inlines computed styles, but inline styles are the safest
//     default for a one-off card.)
//   - Logo is rendered as a CORS-safe <img>; the consumer must wait
//     for the image to fire 'load' before triggering the export.

import type { BrandedTeam } from "@/lib/branded-teams";

export type PlayerShareCardData = {
  nickname: string;
  teamName: string;
  teamCode: string;
  finalRole: string;
  branded: BrandedTeam;
  /** Opponent code; null when no scheduled match yet. */
  opponentCode: string | null;
  /** "RM vs SL" or "Menunggu jadwal match dari admin" */
  matchLine: string;
  /** Short role-mapped quote (from getRoleQuote). */
  quote: string;
  roomTitle: string;
};

export function PlayerShareCard({
  data,
  imgRef,
  logoRef,
}: {
  data: PlayerShareCardData;
  /** Outer ref so the consumer can pass the node into html-to-image. */
  imgRef: React.RefObject<HTMLDivElement | null>;
  /** Logo <img> ref so the consumer can await its 'load' event. */
  logoRef: React.RefObject<HTMLImageElement | null>;
}) {
  // Soft 3D raised look — same elevation language as the rest of the
  // app, scaled up for a 1080×1350 canvas.
  return (
    <div
      ref={imgRef}
      style={{
        width: 1080,
        height: 1350,
        backgroundColor: "#e6e6e2",
        padding: 60,
        boxSizing: "border-box",
        fontFamily: "Inter, system-ui, -apple-system, sans-serif",
        color: "#0e0e12",
        position: "relative",
      }}
    >
      {/* The raised inner panel. */}
      <div
        style={{
          width: "100%",
          height: "100%",
          backgroundColor: "#fafaf7",
          border: "1px solid rgba(15,23,42,0.07)",
          borderRadius: 48,
          boxShadow:
            "inset 0 1px 0 rgba(255,255,255,0.9), 0 1px 2px rgba(15,23,42,0.04), 0 16px 32px rgba(15,23,42,0.07), 0 44px 84px rgba(15,23,42,0.12)",
          padding: 56,
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        {/* Header — eyebrow */}
        <div>
          <div
            style={{
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              color: "#7a7d85",
            }}
          >
            Pak Login Pak
          </div>
          <div
            style={{
              fontSize: 22,
              fontWeight: 600,
              letterSpacing: "0.16em",
              textTransform: "uppercase",
              color: "#7a7d85",
              marginTop: 6,
            }}
          >
            Team Splitter
          </div>
        </div>

        {/* Body — logo + nickname + team + role */}
        <div style={{ display: "flex", gap: 40, alignItems: "center" }}>
          <div style={{ flexShrink: 0 }}>
            <img
              ref={logoRef}
              src={data.branded.logoSrc || ""}
              alt=""
              width={260}
              height={260}
              crossOrigin="anonymous"
              style={{
                width: 260,
                height: 260,
                objectFit: "contain",
                display: "block",
              }}
            />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                fontSize: 64,
                fontWeight: 800,
                letterSpacing: "-0.02em",
                lineHeight: 1.05,
                wordBreak: "break-word",
              }}
            >
              {data.nickname}
            </div>
            <div
              style={{
                marginTop: 24,
                fontSize: 30,
                fontWeight: 600,
                color: "#5b5e66",
              }}
            >
              {data.teamName}{" "}
              <span style={{ color: "#7a7d85" }}>({data.teamCode})</span>
            </div>
            <div
              style={{
                marginTop: 10,
                fontSize: 26,
                fontWeight: 500,
                color: "#5b5e66",
              }}
            >
              Role:{" "}
              <span style={{ color: "#0e0e12", fontWeight: 700 }}>
                {data.finalRole}
              </span>
            </div>
          </div>
        </div>

        {/* Match info */}
        <div>
          <div
            style={{
              fontSize: 20,
              fontWeight: 600,
              letterSpacing: "0.16em",
              textTransform: "uppercase",
              color: "#7a7d85",
            }}
          >
            Match
          </div>
          <div
            style={{
              marginTop: 10,
              fontSize: 38,
              fontWeight: 800,
              letterSpacing: "-0.01em",
              color: "#0e0e12",
            }}
          >
            {data.matchLine}
          </div>
        </div>

        {/* Misi quote */}
        <div>
          <div
            style={{
              fontSize: 20,
              fontWeight: 600,
              letterSpacing: "0.16em",
              textTransform: "uppercase",
              color: "#7a7d85",
            }}
          >
            Misi malam ini
          </div>
          <div
            style={{
              marginTop: 10,
              fontSize: 28,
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

        {/* Footer */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            borderTop: "1px solid rgba(15,23,42,0.07)",
            paddingTop: 24,
          }}
        >
          <div
            style={{
              fontSize: 18,
              fontWeight: 600,
              color: "#7a7d85",
              letterSpacing: "0.04em",
            }}
          >
            {data.roomTitle}
          </div>
          <div
            style={{
              fontSize: 18,
              fontWeight: 600,
              color: "#5b5e66",
              letterSpacing: "0.04em",
            }}
          >
            Cek roster di link room
          </div>
        </div>
      </div>
    </div>
  );
}
