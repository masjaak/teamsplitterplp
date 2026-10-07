import { ConvexError } from "convex/values";
import { buildSingleEliminationStructure } from "../single_elim_builder";
import {
  buildDoubleEliminationStructure,
  isPowerOfTwo,
} from "../double_elim_builder";
import { buildRoundRobinStructure } from "../round_robin_builder";
import { tournamentFormatLabel } from "../tournament_format";
import {
  BRACKET_STATUS,
  MATCH_STATUS,
  normalizeRequestedFormat,
} from "./legacyBracketPolicy";

import type { MutationCtx } from "../_generated/server";

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export async function deleteAllBracketsForRoom(
  ctx: { db: any },
  roomCode: string,
): Promise<void> {
  const matches = await ctx.db
    .query("bracketMatches")
    .withIndex("by_roomCode", (q: any) => q.eq("roomCode", roomCode))
    .collect();
  for (const m of matches) {
    await ctx.db.delete(m._id);
  }
  const brackets = await ctx.db
    .query("brackets")
    .withIndex("by_roomCode", (q: any) => q.eq("roomCode", roomCode))
    .collect();
  for (const b of brackets) {
    await ctx.db.delete(b._id);
  }
}

export async function createBracketFromGeneratedTeamsImpl(
  ctx: MutationCtx,
  {
    roomCode,
    title,
    teamNames,
    bracketMode,
    tournamentFormat,
    creationMode,
    replaceExisting,
  }: {
    roomCode: string;
    title: string;
    teamNames: string[];
    bracketMode?: string;
    tournamentFormat?: string;
    creationMode?: string;
    replaceExisting?: boolean;
  },
) {
  if (teamNames.length < 2) {
    throw new ConvexError("Butuh minimal 2 team untuk generate bracket.");
  }
  const requestedFormat = normalizeRequestedFormat(tournamentFormat ?? bracketMode);
  if (requestedFormat === "double_elimination" && !isPowerOfTwo(teamNames.length)) {
    throw new ConvexError(
      "Double elimination butuh jumlah team kelipatan 2 (4, 8, 16, 32, 64).",
    );
  }

  const existing = await ctx.db
    .query("brackets")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
    .unique();
  if (existing && !replaceExisting) {
    throw new ConvexError(
      "Bracket sudah dibuat. Reset bracket dulu kalau memang mau generate ulang.",
    );
  }
  await deleteAllBracketsForRoom(ctx, roomCode);

  const now = Date.now();
  const bracketId = await ctx.db.insert("brackets", {
    roomCode,
    title: title.trim() || "Bracket Mabar",
    mode: tournamentFormatLabel(requestedFormat),
    tournamentFormat: requestedFormat,
    bracketMode: requestedFormat,
    creationMode: creationMode === "manual" ? "manual" : "random",
    status: BRACKET_STATUS.Active,
    createdAt: now,
    updatedAt: now,
  });

  // Build the FULL tree upfront. Both builders emit matchNumber-keyed
  // graphs with winner wiring; the DE builder additionally emits loser
  // drop wiring + a bracketSection per match. Persist via 2-pass insert.
  type Seed = {
    round: number;
    matchNumber: number;
    teamA?: string;
    teamB?: string;
    section?: "winner" | "loser" | "grand_final";
    nextMatchNumber?: number;
    nextSlot?: "A" | "B";
    loserNextMatchNumber?: number;
    loserNextSlot?: "A" | "B";
  };
  const seeds: Seed[] =
    requestedFormat === "double_elimination"
      ? buildDoubleEliminationStructure(teamNames).matches
      : requestedFormat === "round_robin"
        ? buildRoundRobinStructure(teamNames).matches
        : buildSingleEliminationStructure(teamNames).matches;

  const idByMatchNumber = new Map<number, unknown>();
  for (const seed of seeds) {
    const id = await ctx.db.insert("bracketMatches", {
      bracketId,
      roomCode,
      round: seed.round,
      matchNumber: seed.matchNumber,
      teamAName: seed.teamA,
      teamBName: seed.teamB,
      status: MATCH_STATUS.Upcoming,
      bracketSection:
        requestedFormat === "round_robin" ? "round_robin" : seed.section,
      createdAt: now,
      updatedAt: now,
    });
    idByMatchNumber.set(seed.matchNumber, id);
  }

  // Wire winner + loser links.
  for (const seed of seeds) {
    const myId = idByMatchNumber.get(seed.matchNumber);
    if (!myId) continue;
    const patch: Record<string, unknown> = {};
    if (seed.nextMatchNumber !== undefined) {
      patch.nextMatchId = idByMatchNumber.get(seed.nextMatchNumber);
      patch.nextSlot = seed.nextSlot;
    }
    if (seed.loserNextMatchNumber !== undefined) {
      patch.loserNextMatchId = idByMatchNumber.get(seed.loserNextMatchNumber);
      patch.loserNextSlot = seed.loserNextSlot;
    }
    if (Object.keys(patch).length > 0) {
      await ctx.db.patch(myId as never, patch as never);
    }
  }

  return { bracketId };
}

export async function resetBracketImpl(
  ctx: MutationCtx,
  { roomCode }: { roomCode: string },
) {
  await deleteAllBracketsForRoom(ctx, roomCode);
  return null;
}
