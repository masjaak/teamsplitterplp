import { useRef, useState } from "react";
import { toast } from "sonner";
import { PlayerBadgeChip } from "@/components/ui/player-badge-chip";
import { TeamLogo } from "@/components/ui/team-badge";
import { PlayerShareCard, type PlayerShareCardData } from "@/components/share/PlayerShareCard";
import { findBrandedTeamByName } from "@/lib/branded-teams";
import { buildShareCardFilename } from "@/lib/share-card-filename";
import { buildShareText } from "@/lib/share-team";
import { getPlayerCardQuote } from "@/lib/share-quote-bank";
import { getSpecialPlayerFlavor } from "@/lib/special-player-flavor";
import { derivePlayerMatchResult, type PlayerMatchResult } from "@/lib/player-match-result";
import {
  derivePersonalConfirmation,
  type ConfirmationViewModel,
} from "@/lib/personal-confirmation";
import { findOpponentTeamName } from "@/lib/room-match-utils";
import type { BracketMatchRow } from "@/lib/brackets";
import type { Player } from "@/lib/players";
import type { SubmissionLock } from "@/lib/submissionLock";

export function SubmittedConfirmationCard({
  lock,
  players,
  bracketReady,
  matches,
  roomCode,
  roomTitle,
}: {
  lock: SubmissionLock;
  players: Player[] | null;
  bracketReady: boolean;
  /** Bracket matches — used to find the user's opponent team for the
   *  Share My Team button. Empty array when bracket isn't generated. */
  matches: BracketMatchRow[];
  roomCode: string;
  /** Room title — surfaced on the downloadable share card. */
  roomTitle: string;
}) {
  // Lookup the user's Convex player row by lock nickname
  // (case-insensitive). Lock + Convex are independent sources of truth;
  // we prefer the Convex row when present so post-split state (team +
  // assigned role) is visible.
  const me = players?.find((p) => p.nickname.toLowerCase() === lock.nickname.toLowerCase()) ?? null;
  const vm: ConfirmationViewModel = derivePersonalConfirmation(me, players ?? [], lock.nickname);

  // Tail message — what the user should do next. Derived from the
  // confirmation state and from whether a bracket exists yet.
  let tail: string;
  if (vm.kind === "HasTeam") {
    tail = bracketReady ? "Cek Jadwal Match di bawah." : "Menunggu admin generate match schedule.";
  } else if (vm.kind === "Cadangan") {
    tail = "Tunggu info admin kalau ada slot tambahan.";
  } else if (vm.kind === "Waiting") {
    tail = "Cek lagi setelah admin generate team.";
  } else {
    tail = bracketReady ? "Cek Jadwal Match di bawah." : "Menunggu admin melakukan split team.";
  }

  return (
    <div className="soft-card p-6 text-sm sm:p-7">
      {/* Top: title */}
      <p className="font-semibold" style={{ color: "var(--ink)" }}>
        Data kamu sudah masuk list mabar.
      </p>

      {/* Middle: logo column (HasTeam only) + user info block.
       * Grid keeps logo and text aligned; min-w-0 on the text cell
       * lets long team names wrap inside their column without
       * pushing the logo off-axis. */}
      <div
        className={
          vm.kind === "HasTeam"
            ? "mt-4 grid grid-cols-[80px_minmax(0,1fr)] items-start gap-4 sm:gap-5"
            : "mt-4"
        }
      >
        {vm.kind === "HasTeam" && <TeamLogo team={vm.teamName} size="xl" />}
        <div className="min-w-0">
          <p
            className="text-base font-semibold"
            style={{ color: "var(--ink)", overflowWrap: "anywhere" }}
          >
            {vm.nickname}
          </p>
          <div className="mt-1">
            <PlayerBadgeChip nickname={vm.nickname} />
          </div>
          {vm.kind === "HasTeam" && (
            <dl className="mt-2 space-y-1 text-sm">
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-[var(--ink-muted)]">Team:</dt>
                <dd
                  className="font-semibold text-[var(--ink)]"
                  style={{ overflowWrap: "anywhere" }}
                >
                  {vm.teamName}
                </dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-[var(--ink-muted)]">Role final:</dt>
                <dd className="font-semibold text-[var(--ink)]">{vm.finalRole}</dd>
              </div>
            </dl>
          )}
          {vm.kind === "Cadangan" && (
            <dl className="mt-2 space-y-1 text-sm">
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-[var(--ink-muted)]">Status:</dt>
                <dd className="font-semibold text-[var(--ink)]">Cadangan</dd>
              </div>
              {vm.preferRoles && (
                <div className="flex flex-wrap gap-x-2">
                  <dt className="text-[var(--ink-muted)]">Prefer role:</dt>
                  <dd className="font-medium text-[var(--ink)]">{vm.preferRoles}</dd>
                </div>
              )}
            </dl>
          )}
          {vm.kind === "Waiting" && (
            <dl className="mt-2 space-y-1 text-sm">
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-[var(--ink-muted)]">Status:</dt>
                <dd className="font-semibold text-[var(--ink)]">Menunggu admin split team</dd>
              </div>
              {vm.preferRoles && (
                <div className="flex flex-wrap gap-x-2">
                  <dt className="text-[var(--ink-muted)]">Prefer role:</dt>
                  <dd className="font-medium text-[var(--ink)]">{vm.preferRoles}</dd>
                </div>
              )}
            </dl>
          )}
          {/* Generic state shows just the nickname — no info block. */}
        </div>
      </div>

      {/* Bottom: helper / what's next. */}
      <p className="mt-4 text-xs" style={{ color: "var(--ink-muted)" }}>
        {tail}
      </p>

      {/* Share My Team — only when the user has an active team
       * assignment AND the bracket is generated. Cadangan / Waiting /
       * Generic states never see this action. */}
      {vm.kind === "HasTeam" && (
        <ShareMyTeamButton
          nickname={vm.nickname}
          teamName={vm.teamName}
          finalRole={vm.finalRole}
          mood={me?.mood ?? ""}
          matches={matches}
          roomCode={roomCode}
          roomTitle={roomTitle}
          quote={getPlayerCardQuote({
            // Stable seed: roomCode is the slug, persisted per room,
            // so every reload picks the same shuffled-quote slot.
            roomId: roomCode,
            playerId: me?.id ?? "",
            nickname: vm.nickname,
            // Role priority: assigned (post-Split) > main > secondary
            // → role-pooled quote. Falls through to Flex when empty.
            assignedRole: me?.assigned_role ?? "",
            mainRole: me?.main_role ?? "",
            secondaryRole: me?.secondary_role ?? "",
            // Pass the full roster so the helper can give every
            // player in the room a UNIQUE quote within their role
            // pool (when same-role siblings ≤ pool size).
            allPlayerIds: (players ?? []).map((p) => p.id),
          })}
          matchResult={derivePlayerMatchResult({
            playerId: me?.id ?? "",
            playerTeamName: vm.teamName,
            playerStatus: me?.status ?? "Ready",
            matches,
            resolveCode: (n) => (n ? findBrandedTeamByName(n).code : ""),
          })}
        />
      )}
    </div>
  );
}

function ShareMyTeamButton({
  nickname,
  teamName,
  finalRole,
  mood,
  matches,
  roomCode,
  roomTitle,
  quote,
  matchResult,
}: {
  nickname: string;
  teamName: string;
  finalRole: string;
  /** Optional. Empty / undefined hides the Mood chip on the card. */
  mood?: string;
  matches: BracketMatchRow[];
  roomCode: string;
  roomTitle: string;
  /** Pre-resolved by the parent so the same player gets the same
   *  quote across the share text + the downloadable card. */
  quote: string;
  /** Player Card Result Mode (Phase 4). When status === 'finished'
   *  the share card switches to HASIL MATCH layout with WIN/LOSE +
   *  score + optional MVP. Otherwise the original MISI block stays. */
  matchResult: PlayerMatchResult;
}) {
  // Hidden share card — only mounted when 'downloading' is true so
  // the public room page stays light. After capture we unmount it.
  const [downloading, setDownloading] = useState(false);
  const [cardData, setCardData] = useState<PlayerShareCardData | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const logoRef = useRef<HTMLImageElement | null>(null);
  const opponentLogoRef = useRef<HTMLImageElement | null>(null);

  // Resolve branded code + opponent code at click time so we can use
  // the latest data without re-rendering on every parent render.
  async function onCopy() {
    const me = findBrandedTeamByName(teamName);
    const opponentName = findOpponentTeamName(teamName, matches);
    const opponentCode = opponentName ? findBrandedTeamByName(opponentName).code : null;
    const text = buildShareText({
      nickname,
      teamName,
      teamCode: me.code,
      role: finalRole,
      opponentCode,
      quote,
      roomUrl:
        typeof window !== "undefined"
          ? `${window.location.origin}/room/${roomCode}`
          : `/room/${roomCode}`,
    });
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        toast.success("Share text berhasil dicopy. Siap ditempel ke WhatsApp.");
        return;
      }
      throw new Error("clipboard unavailable");
    } catch {
      toast.error("Gagal copy otomatis, coba salin manual.");
    }
  }

  async function onDownload() {
    if (downloading) return;
    setDownloading(true);
    try {
      const branded = findBrandedTeamByName(teamName);
      const opponentName = findOpponentTeamName(teamName, matches);
      const opponentBranded = opponentName ? findBrandedTeamByName(opponentName) : null;
      const opponentCode = opponentBranded ? opponentBranded.code : null;
      const role = (finalRole || "").trim() || "Flex";
      setCardData({
        nickname,
        teamName,
        teamCode: branded.code,
        finalRole: role,
        branded,
        opponentBranded,
        opponentCode,
        quote,
        roomTitle,
        mood: mood || undefined,
        specialFlavor: getSpecialPlayerFlavor(nickname),
        matchResult: {
          status: matchResult.status,
          result: matchResult.result,
          scoreLabel: matchResult.scoreLabel,
          isMvp: matchResult.isMvp,
        },
      });
      // Wait two animation frames so React commits the hidden card
      // BEFORE we try to read it. Then wait for BOTH logos to fully
      // decode (or fall back to their onError state).
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      const waitForImg = (img: HTMLImageElement | null) =>
        new Promise<void>((r) => {
          if (!img || img.complete) return r();
          const done = () => {
            img.removeEventListener("load", done);
            img.removeEventListener("error", done);
            r();
          };
          img.addEventListener("load", done);
          img.addEventListener("error", done);
        });
      await Promise.all([waitForImg(logoRef.current), waitForImg(opponentLogoRef.current)]);
      if (!cardRef.current) throw new Error("card not mounted");
      // Dynamic import — keeps html-to-image out of the initial
      // bundle for users who never click Download.
      const htmlToImage = await import("html-to-image");
      const dataUrl = await htmlToImage.toPng(cardRef.current, {
        cacheBust: true,
        pixelRatio: 1,
      });
      const filename = buildShareCardFilename({ nickname, teamName });
      const link = document.createElement("a");
      link.href = dataUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast.success("Card berhasil di-download.");
    } catch {
      toast.error("Gagal membuat card, coba lagi.");
    } finally {
      setCardData(null);
      setDownloading(false);
    }
  }

  return (
    <div className="mt-4 flex flex-wrap gap-2">
      <button
        type="button"
        onClick={onCopy}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-frame)]"
      >
        Share team gue
      </button>
      <button
        type="button"
        onClick={onDownload}
        disabled={downloading}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-frame)] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {downloading ? "Membuat card..." : "Download card"}
      </button>
      {/* Offscreen mount for the export. Position absolute -9999px
       * so the card never affects scroll height or visible layout
       * even mid-render. */}
      {cardData && (
        <div
          aria-hidden
          style={{
            position: "fixed",
            left: -10000,
            top: -10000,
            pointerEvents: "none",
          }}
        >
          <PlayerShareCard
            data={cardData}
            imgRef={cardRef}
            logoRef={logoRef}
            opponentLogoRef={opponentLogoRef}
          />
        </div>
      )}
    </div>
  );
}
