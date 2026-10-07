import { computeRoundRobinStandings } from "../round_robin_standings";
import { BRACKET_STATUS, MATCH_STATUS } from "./legacyBracketPolicy";

export async function finishRoundRobinIfComplete(
  ctx: { db: any },
  bracketId: unknown,
): Promise<void> {
  const bracket = await ctx.db.get(bracketId);
  if (!bracket) return;
  const matches = await ctx.db
    .query("bracketMatches")
    .withIndex("by_bracketId", (q: any) => q.eq("bracketId", bracketId))
    .collect();
  if (matches.length === 0) return;
  const allFinished = matches.every(
    (m: any) => m.status === MATCH_STATUS.Finished || m.status === MATCH_STATUS.Bye,
  );
  const standings = computeRoundRobinStandings(matches);
  await ctx.db.patch(bracket._id, {
    status: allFinished ? BRACKET_STATUS.Finished : BRACKET_STATUS.Active,
    championTeamName: allFinished ? standings[0]?.teamName : undefined,
    updatedAt: Date.now(),
  });
}

// ---------------------------------------------------------------------------
// Round progression (private helper)
// ---------------------------------------------------------------------------

/**
 * Propagate the winner of a freshly-finished match into its
 * pre-existing downstream slot. The full bracket tree was created
 * upfront by `createBracketFromGeneratedTeams` (with `nextMatchId`
 * + `nextSlot` already wired), so this just patches one record:
 * the next match's teamAName or teamBName based on slot.
 *
 * If the finished match has no `nextMatchId` it is the final — set
 * the bracket's championTeamName instead.
 */

export async function propagateWinner(
  ctx: { db: any },
  matchId: unknown,
  winnerTeamName: string,
): Promise<void> {
  const match = await ctx.db.get(matchId);
  if (!match) return;

  // Final match → mark bracket Finished.
  if (!match.nextMatchId) {
    const bracket = await ctx.db
      .query("brackets")
      .withIndex("by_roomCode", (q: any) => q.eq("roomCode", match.roomCode))
      .unique();
    if (bracket) {
      await ctx.db.patch(bracket._id, {
        status: BRACKET_STATUS.Finished,
        championTeamName: winnerTeamName,
        updatedAt: Date.now(),
      });
    }
    return;
  }

  // Non-final → patch the linked next match's slot.
  const slotField = match.nextSlot === "B" ? "teamBName" : "teamAName";
  await ctx.db.patch(match.nextMatchId, {
    [slotField]: winnerTeamName,
    updatedAt: Date.now(),
  });
  await resolveByeIfReady(ctx, match.nextMatchId);
}

/**
 * Double-elimination loser drop. When a WB match finishes, its loser is
 * placed into the wired lower-bracket slot. No-op for single-elim matches
 * (no `loserNextMatchId`).
 */

export async function propagateLoser(
  ctx: { db: any },
  matchId: unknown,
  loserTeamName: string,
): Promise<void> {
  const match = await ctx.db.get(matchId);
  if (!match || !match.loserNextMatchId) return;
  const slotField = match.loserNextSlot === "B" ? "teamBName" : "teamAName";
  await ctx.db.patch(match.loserNextMatchId, {
    [slotField]: loserTeamName,
    updatedAt: Date.now(),
  });
  await resolveByeIfReady(ctx, match.loserNextMatchId);
}

/** Finds the upstream match feeding (match, slot), with the edge kind. */

async function findFeeder(
  ctx: { db: any },
  match: any,
  slot: "A" | "B",
): Promise<{ src: any; kind: "winner" | "loser" } | null> {
  const siblings = await ctx.db
    .query("bracketMatches")
    .withIndex("by_bracketId", (q: any) => q.eq("bracketId", match.bracketId))
    .collect();
  for (const f of siblings) {
    if (f.nextMatchId === match._id && (f.nextSlot ?? "A") === slot)
      return { src: f, kind: "winner" };
    if (f.loserNextMatchId === match._id && (f.loserNextSlot ?? "A") === slot)
      return { src: f, kind: "loser" };
  }
  return null;
}

type SlotFill = "team" | "empty" | "pending";

/** Resolves whether a slot has a team, is permanently empty, or still pending. */

async function slotFillOf(ctx: { db: any }, match: any, slot: "A" | "B"): Promise<SlotFill> {
  const name = slot === "A" ? match.teamAName : match.teamBName;
  if (name) return "team";
  const bye = slot === "A" ? match.slotABye : match.slotBBye;
  if (bye) return "empty";
  const feeder = await findFeeder(ctx, match, slot);
  if (!feeder) return "empty"; // seed slot with no team → permanent BYE
  const F = feeder.src;
  if (F.status === MATCH_STATUS.Bye) {
    // A BYE feeder produced a winner (already propagated) but no loser; a
    // dead (both-empty) feeder produced neither.
    if (feeder.kind === "loser") return "empty";
    return F.winnerTeamName ? "pending" : "empty";
  }
  return "pending"; // real upstream match, not yet decided
}

/**
 * Auto-advances a match as a BYE when exactly one team is present and the
 * other slot can never be filled (seed gap, or the loser slot of a WB bye).
 * Cascades forward. Idempotent + safe to call at start and during play.
 */

export async function resolveByeIfReady(ctx: { db: any }, matchId: unknown): Promise<void> {
  const m = await ctx.db.get(matchId);
  if (!m || m.status !== MATCH_STATUS.Upcoming) return;
  const sa = await slotFillOf(ctx, m, "A");
  const sb = await slotFillOf(ctx, m, "B");
  const present = (sa === "team" ? 1 : 0) + (sb === "team" ? 1 : 0);

  if (present === 2) return; // real match — play it
  if (present === 1) {
    const other = sa === "team" ? sb : sa;
    if (other !== "empty") return; // sibling still pending — wait
    const winner = (sa === "team" ? m.teamAName : m.teamBName) as string;
    await ctx.db.patch(m._id, {
      winnerTeamName: winner,
      byeTeamName: winner,
      status: MATCH_STATUS.Bye,
      updatedAt: Date.now(),
    });
    await propagateWinner(ctx, m._id, winner);
    if (m.loserNextMatchId) await resolveByeIfReady(ctx, m.loserNextMatchId);
    return;
  }
  // present === 0 → dead only if BOTH slots are permanently empty.
  if (sa === "empty" && sb === "empty") {
    await ctx.db.patch(m._id, { status: MATCH_STATUS.Bye, updatedAt: Date.now() });
    if (m.nextMatchId) await resolveByeIfReady(ctx, m.nextMatchId);
    if (m.loserNextMatchId) await resolveByeIfReady(ctx, m.loserNextMatchId);
  }
}

/**
 * Reverts a dropped loser from the lower bracket when a WB match is reset.
 * Mirrors cascadeClearDownstream but follows `loserNextMatchId`. Recurses
 * through any downstream matches that already consumed the dropped team.
 * No-op for single-elim.
 */

export async function cascadeClearLoserDrop(
  ctx: { db: any },
  matchId: unknown,
  oldLoserTeamName: string | undefined,
): Promise<void> {
  const match = await ctx.db.get(matchId);
  if (!match || !match.loserNextMatchId || !oldLoserTeamName) return;
  const target = await ctx.db.get(match.loserNextMatchId);
  if (!target) return;
  const slotField = match.loserNextSlot === "B" ? "teamBName" : "teamAName";
  const current = match.loserNextSlot === "B" ? target.teamBName : target.teamAName;
  if (current !== oldLoserTeamName) return;

  // If the target already played with this team, revert it first.
  if (target.status === MATCH_STATUS.Finished) {
    await cascadeClearDownstream(ctx, target._id, target.winnerTeamName);
    await cascadeClearLoserDrop(ctx, target._id, target.loserTeamName);
    await ctx.db.patch(target._id, {
      teamAScore: undefined,
      teamBScore: undefined,
      winnerTeamName: undefined,
      loserTeamName: undefined,
      status: MATCH_STATUS.Upcoming,
      updatedAt: Date.now(),
    });
  }
  await ctx.db.patch(target._id, { [slotField]: undefined, updatedAt: Date.now() });

  const bracket = await ctx.db
    .query("brackets")
    .withIndex("by_roomCode", (q: any) => q.eq("roomCode", match.roomCode))
    .unique();
  if (bracket && bracket.status === BRACKET_STATUS.Finished) {
    await ctx.db.patch(bracket._id, {
      status: BRACKET_STATUS.Active,
      championTeamName: undefined,
      updatedAt: Date.now(),
    });
  }
}

/**
 * Cascade-clear: when a finished match is reverted (or when its
 * winner changes), we must purge that winner from any downstream
 * matches that already received it. Recursive — propagates as far
 * as the chain of finished downstream matches goes.
 */

export async function cascadeClearDownstream(
  ctx: { db: any },
  matchId: unknown,
  oldWinnerTeamName: string | undefined,
): Promise<void> {
  const match = await ctx.db.get(matchId);
  if (!match || !match.nextMatchId || !oldWinnerTeamName) return;

  const downstream = await ctx.db.get(match.nextMatchId);
  if (!downstream) return;

  // Decide which slot held the old winner.
  const slotField =
    match.nextSlot === "B" ? "teamBName" : "teamAName";
  const currentSlotValue =
    match.nextSlot === "B" ? downstream.teamBName : downstream.teamAName;

  if (currentSlotValue !== oldWinnerTeamName) return; // nothing to clean

  // If downstream was Finished and its winner depended on the old
  // value, recurse before clearing this slot.
  if (downstream.status === MATCH_STATUS.Finished) {
    await cascadeClearDownstream(ctx, downstream._id, downstream.winnerTeamName);
    await ctx.db.patch(downstream._id, {
      teamAScore: undefined,
      teamBScore: undefined,
      winnerTeamName: undefined,
      loserTeamName: undefined,
      status: MATCH_STATUS.Upcoming,
      updatedAt: Date.now(),
    });
  }

  await ctx.db.patch(downstream._id, {
    [slotField]: undefined,
    updatedAt: Date.now(),
  });

  // If the bracket was Finished due to this chain, revert it.
  const bracket = await ctx.db
    .query("brackets")
    .withIndex("by_roomCode", (q: any) => q.eq("roomCode", match.roomCode))
    .unique();
  if (bracket && bracket.status === BRACKET_STATUS.Finished) {
    await ctx.db.patch(bracket._id, {
      status: BRACKET_STATUS.Active,
      championTeamName: undefined,
      updatedAt: Date.now(),
    });
  }
}
