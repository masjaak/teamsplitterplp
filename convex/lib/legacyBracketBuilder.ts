import { ConvexError } from "convex/values";
import { buildSingleEliminationStructure } from "../single_elim_builder";
import {
  buildDoubleEliminationStructure,
  isPowerOfTwo,
} from "../double_elim_builder";
import { tournamentFormatLabel } from "../tournament_format";
import { nextPow2, seedPositions, isPow2 } from "../seed_positions";
import { validateTeamName } from "../../src/lib/team-name-validation";
import {
  canAssignTeamToSlot,
  canStartTournament,
  type R1MatchView,
} from "../tournament_builder_guards";
import {
  BRACKET_STATUS,
  MATCH_STATUS,
  normalizeRequestedFormat,
} from "./legacyBracketPolicy";
import { resolveByeIfReady } from "./legacyBracketGraph";
import { deleteAllBracketsForRoom } from "./legacyBracketLifecycle";

import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

// ---------------------------------------------------------------------------
// Tournament Builder (Phase 8.1)
//
// Create a bracket STRUCTURE before teams exist (empty TBD slots + auto BYEs),
// assign teams to R1 slots later, then start (resolving BYEs via the existing
// propagateWinner). Reuses the single/double-elim builders for wiring and the
// existing advancement engine — no engine rebuild.
// ---------------------------------------------------------------------------

type BuilderSeed = {
  round: number;
  matchNumber: number;
  section?: "winner" | "loser" | "grand_final";
  nextMatchNumber?: number;
  nextSlot?: "A" | "B";
  loserNextMatchNumber?: number;
  loserNextSlot?: "A" | "B";
};

const isFirstRound = (m: { round: number; bracketSection?: string }) =>
  m.bracketSection ? m.bracketSection === "winner" && m.round === 1 : m.round === 1;

async function firstRoundMatches(ctx: { db: any }, bracketId: unknown) {
  const all = await ctx.db
    .query("bracketMatches")
    .withIndex("by_bracketId", (q: any) => q.eq("bracketId", bracketId))
    .collect();
  return all
    .filter((m: any) => isFirstRound(m))
    .sort((a: any, b: any) => a.matchNumber - b.matchNumber);
}

export async function createTournamentStructureImpl(
  ctx: MutationCtx,
  {
    roomCode,
    title,
    teamCount,
    bracketMode,
    tournamentFormat,
    creationMode,
    replaceExisting,
  }: {
    roomCode: string;
    title: string;
    teamCount: number;
    bracketMode?: string;
    tournamentFormat?: string;
    creationMode?: string;
    replaceExisting?: boolean;
  },
) {
  if (teamCount < 2) throw new ConvexError("Butuh minimal 2 team.");
  const requestedFormat = normalizeRequestedFormat(tournamentFormat ?? bracketMode);
  if (requestedFormat === "round_robin") {
    throw new ConvexError("Round robin harus dibuat dari daftar team, bukan struktur slot.");
  }
  if (requestedFormat === "double_elimination" && !isPowerOfTwo(teamCount)) {
    throw new ConvexError("Double elimination butuh jumlah team kelipatan 2 (4, 8, 16, 32, 64).");
  }
  const B = requestedFormat === "double_elimination" ? teamCount : nextPow2(teamCount);
  const byeCount = B - teamCount;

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
    creationMode: creationMode ?? "manual",
    teamCount,
    slotCount: B,
    status: BRACKET_STATUS.Draft,
    createdAt: now,
    updatedAt: now,
  });

  const placeholders = Array.from({ length: B }, (_, i) => `__s${i}__`);
  const seeds: BuilderSeed[] = requestedFormat === "double_elimination"
    ? buildDoubleEliminationStructure(placeholders).matches
    : buildSingleEliminationStructure(placeholders).matches;
  const sp = requestedFormat === "single_elimination" && byeCount > 0 ? seedPositions(B) : null;

  const idByMatchNumber = new Map<number, unknown>();
  let r1Index = 0;
  for (const seed of seeds) {
    const r1 = isFirstRound({ round: seed.round, bracketSection: seed.section });
    let slotABye: boolean | undefined;
    let slotBBye: boolean | undefined;
    if (r1 && sp) {
      if (sp[2 * r1Index] > teamCount) slotABye = true;
      if (sp[2 * r1Index + 1] > teamCount) slotBBye = true;
    }
    if (r1) r1Index++;
    const id = await ctx.db.insert("bracketMatches", {
      bracketId,
      roomCode,
      round: seed.round,
      matchNumber: seed.matchNumber,
      teamAName: undefined, // TBD
      teamBName: undefined, // TBD
      status: MATCH_STATUS.Upcoming,
      bracketSection: seed.section,
      slotABye,
      slotBBye,
      createdAt: now,
      updatedAt: now,
    });
    idByMatchNumber.set(seed.matchNumber, id);
  }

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
    if (Object.keys(patch).length > 0) await ctx.db.patch(myId as never, patch as never);
  }

  return { bracketId, slotCount: B, byeCount };
}

export async function assignTeamToSlotImpl(
  ctx: MutationCtx,
  {
    matchId,
    slot,
    teamName,
  }: {
    matchId: Id<"bracketMatches">;
    slot: string;
    teamName?: string;
  },
) {
  const match = await ctx.db.get(matchId);
  if (!match) throw new ConvexError("Match tidak ditemukan.");
  const bracket = await ctx.db
    .query("brackets")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", match.roomCode))
    .unique();
  const isA = slot === "A";
  // Validate the team name FIRST so a bad string is rejected with a
  // specific message (length / control char / type) rather than the
  // generic guard's "duplicate"-shaped reasons.
  let cleanedName: string | null = null;
  if (teamName !== undefined && teamName !== null && teamName !== "") {
    const result = validateTeamName(teamName);
    if (!result.ok) throw new ConvexError(result.message);
    cleanedName = result.cleaned;
  }
  // Load OTHER R1 matches once so the guard can detect duplicates.
  const allR1 = await firstRoundMatches(ctx, match.bracketId);
  const otherR1Matches: R1MatchView[] = allR1
    .filter((m: any) => m._id !== match._id)
    .map((m: any) => ({
      id: String(m._id),
      isFirstRound: true,
      teamAName: m.teamAName,
      teamBName: m.teamBName,
      slotABye: m.slotABye,
      slotBBye: m.slotBBye,
    }));
  const verdict = canAssignTeamToSlot({
    bracket: bracket
      ? { status: bracket.status as "Draft" | "Active" | "Finished" }
      : null,
    match: {
      id: String(match._id),
      isFirstRound: isFirstRound(match),
      teamAName: match.teamAName,
      teamBName: match.teamBName,
      slotABye: match.slotABye,
      slotBBye: match.slotBBye,
    },
    slot: isA ? "A" : "B",
    name: cleanedName,
    otherR1Matches,
  });
  if (!verdict.allowed) throw new ConvexError(verdict.reason);
  await ctx.db.patch(matchId, {
    [isA ? "teamAName" : "teamBName"]: cleanedName ?? undefined,
    updatedAt: Date.now(),
  });
  return null;
}

export async function autoAssignTeamsImpl(
  ctx: MutationCtx,
  {
    roomCode,
    teamNames,
    mode,
  }: {
    roomCode: string;
    teamNames: string[];
    mode?: string;
  },
) {
  const bracket = await ctx.db
    .query("brackets")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
    .unique();
  if (!bracket) throw new ConvexError("Bracket tidak ditemukan.");
  if (bracket.status !== BRACKET_STATUS.Draft) {
    throw new ConvexError("Bracket sudah berjalan.");
  }
  const r1 = await firstRoundMatches(ctx, bracket._id);
  const B = bracket.slotCount ?? r1.length * 2;
  const N = bracket.teamCount ?? teamNames.length;

  // Ordered list of assignable seats, BY SEED, so fewer-than-slot teams
  // land in the top seeds and every empty seat pairs with a real team
  // (team-vs-BYE) instead of creating BYE-vs-BYE dead matches.
  const order: Array<{ id: unknown; slot: "A" | "B" }> = [];
  if (!isPow2(B)) {
    for (const m of r1) {
      order.push({ id: m._id, slot: "A" });
      order.push({ id: m._id, slot: "B" });
    }
  } else {
    const sp = seedPositions(B);
    const seats: Array<{ seed: number; id: unknown; slot: "A" | "B" }> = [];
    for (let p = 0; p < B; p++) {
      if (sp[p] > N) continue; // pre-marked bye seat
      const i = Math.floor(p / 2);
      if (!r1[i]) continue;
      seats.push({ seed: sp[p], id: r1[i]._id, slot: p % 2 === 0 ? "A" : "B" });
    }
    seats.sort((a, b) => a.seed - b.seed);
    for (const s of seats) order.push({ id: s.id, slot: s.slot });
  }

  let names = [...teamNames];
  // Validate every name up-front. We bail before touching the DB so a
  // bad input doesn't leave the bracket half-assigned. Same shared
  // rule set as the client.
  const cleaned: string[] = [];
  for (const raw of names) {
    const result = validateTeamName(raw);
    if (!result.ok) throw new ConvexError(result.message);
    cleaned.push(result.cleaned);
  }
  names = cleaned;
  if (mode === "random") {
    for (let i = names.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [names[i], names[j]] = [names[j], names[i]];
    }
  }

  const now = Date.now();
  for (const m of r1) {
    await ctx.db.patch(m._id, { teamAName: undefined, teamBName: undefined, updatedAt: now });
  }
  const count = Math.min(order.length, names.length);
  for (let k = 0; k < count; k++) {
    await ctx.db.patch(order[k].id as never, {
      [order[k].slot === "A" ? "teamAName" : "teamBName"]: names[k],
      updatedAt: now,
    } as never);
  }
  return { assigned: count };
}

export async function startTournamentImpl(
  ctx: MutationCtx,
  { roomCode }: { roomCode: string },
) {
  const bracket = await ctx.db
    .query("brackets")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
    .unique();
  const r1 = bracket
    ? await firstRoundMatches(ctx, bracket._id)
    : ([] as Array<{
        _id: unknown;
        teamAName?: string;
        teamBName?: string;
        slotABye?: boolean;
        slotBBye?: boolean;
      }>);
  const verdict = canStartTournament({
    bracket: bracket
      ? { status: bracket.status as "Draft" | "Active" | "Finished" }
      : null,
    r1Matches: r1.map((m: any) => ({
      id: String(m._id),
      isFirstRound: true,
      teamAName: m.teamAName,
      teamBName: m.teamBName,
      slotABye: m.slotABye,
      slotBBye: m.slotBBye,
    })),
  });
  if (!verdict.allowed) throw new ConvexError(verdict.reason);
  // bracket is non-null here because the guard would have rejected
  // a missing bracket. Re-narrow for TypeScript.
  if (!bracket) throw new ConvexError("Bracket tidak ditemukan.");

  const now = Date.now();
  const all = await ctx.db
    .query("bracketMatches")
    .withIndex("by_bracketId", (q) => q.eq("bracketId", bracket._id))
    .collect();
  // Resolve BYEs in matchNumber order so upstream byes propagate before
  // downstream matches are evaluated. Empty seats / missing losers cascade.
  const ordered = [...all].sort((a, b) => a.matchNumber - b.matchNumber);
  for (const m of ordered) {
    await resolveByeIfReady(ctx, m._id);
  }
  await ctx.db.patch(bracket._id, { status: BRACKET_STATUS.Active, updatedAt: now });
  return null;
}
