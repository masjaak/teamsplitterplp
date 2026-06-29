// Phase 2 — pure helpers for matching a logged-in Clerk member to an
// imported `memberDatabaseRows` record, deriving the onboarding link
// state, mapping a row to profile prefill, and the link-flow state
// machine. Plus a safety guard that detects when the local Convex
// deployment points at production (used to BLOCK deploy/push).
//
// SECURITY NOTE (important): this Convex project does NOT verify the
// Clerk JWT server-side — `clerkUserId`/`email` are supplied by the
// client (the documented staging model; see convex/profiles.ts). So
// these helpers are written defensively: auto-link is allowed ONLY for
// an unambiguous strong match on an unclaimed row; everything else goes
// through an admin-reviewed claim. Private fields (phone/rawRow) are
// never surfaced by the layers that consume this module.

import type { MemberStatus } from "./member-import";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type MatchConfidence = "strong" | "medium" | "weak" | "none";
export type MatchReason = "email" | "username" | "mlbbId" | "nickname" | "fuzzy";

/** Identity gathered from Clerk + (optionally) an existing profile. */
export interface MatchInput {
  clerkUserId: string;
  email?: string;
  username?: string;
  fullName?: string;
  // From an existing profile, if the user already has one.
  profileNickname?: string;
  profileMlbbId?: string;
}

/** The subset of a memberDatabaseRow needed to match (no private fields). */
export interface MatchRow {
  id: string;
  email?: string;
  plpUsername?: string;
  mlbbNickname?: string;
  mlbbId?: string;
  displayName?: string;
  role?: string;
  rank?: string;
  status: MemberStatus;
  matchedClerkUserId?: string;
}

export interface MatchResult {
  row: MatchRow;
  confidence: MatchConfidence;
  reason: MatchReason | null;
}

// ---------------------------------------------------------------------------
// Normalization
// ---------------------------------------------------------------------------

const norm = (v: string | undefined | null): string =>
  (v ?? "").normalize("NFKC").trim().toLowerCase();

/** Letters+digits only — for fuzzy name comparison. */
const alnum = (v: string | undefined | null): string => norm(v).replace(/[^a-z0-9]/g, "");

/**
 * Normalize a Mobile Legends ID into its primary numeric id + optional
 * zone/server id. Handles the formats that show up in imported sheets:
 *   "28844695"          → { id: "28844695", zone: null }
 *   "28844695 (1234)"   → { id: "28844695", zone: "1234" }
 *   "28844695(1234)"    → { id: "28844695", zone: "1234" }
 *   "28844695 - 1234"   → { id: "28844695", zone: "1234" }
 * Matching compares the primary `id` only; `zone` is preserved so we
 * never erase a useful display value. Non-numeric / blank → empty id.
 */
export interface NormalizedMlbbId {
  id: string;
  zone: string | null;
}

export function normalizeMlbbId(raw: string | undefined | null): NormalizedMlbbId {
  const groups = (raw ?? "").match(/\d+/g) ?? [];
  return { id: groups[0] ?? "", zone: groups[1] ?? null };
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  if (Math.abs(a.length - b.length) > 3) return 99;
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return dp[b.length];
}

// ---------------------------------------------------------------------------
// Single-row classification
// ---------------------------------------------------------------------------

/**
 * Classify one imported row against the user identity. Priority:
 *   1. MLBB ID exact (normalized) → strong/mlbbId   ← primary key
 *   2. email exact                → strong/email     ← strong fallback
 *   3. username↔plpUsername exact → MEDIUM/username  ← never auto-links
 *      (usernames collide; a username-only hit is a review candidate)
 *   4. nickname exact (profile nickname OR username) → medium/nickname
 *   5. fuzzy fullName ~ displayName → medium/weak/fuzzy
 *   else none.
 */
export function classifyMatch(input: MatchInput, row: MatchRow): MatchResult {
  // 1. MLBB ID — the strongest identity key for the PLP member database.
  //    Compare normalized primary digits so zone/server formatting like
  //    "28844695 (1234)" still matches "28844695".
  const inputId = normalizeMlbbId(input.profileMlbbId).id;
  if (inputId && normalizeMlbbId(row.mlbbId).id === inputId) {
    return { row, confidence: "strong", reason: "mlbbId" };
  }

  // 2. Email — strong fallback (not everyone signs in with the imported
  //    email, so this is secondary to MLBB ID).
  const email = norm(input.email);
  if (email && norm(row.email) === email) {
    return { row, confidence: "strong", reason: "email" };
  }

  // 3. Username — WEAK on its own. Usernames can be similar/duplicated,
  //    so a username-only match is "medium": it surfaces as an
  //    admin-reviewed claim candidate but NEVER auto-links (pickAutoLink
  //    requires "strong").
  const username = norm(input.username);
  if (username && norm(row.plpUsername) === username) {
    return { row, confidence: "medium", reason: "username" };
  }

  const nickCandidates = [norm(input.profileNickname), norm(input.username)].filter(Boolean);
  const rowNick = norm(row.mlbbNickname);
  if (rowNick && nickCandidates.includes(rowNick)) {
    return { row, confidence: "medium", reason: "nickname" };
  }

  const fullName = alnum(input.fullName);
  const displayName = alnum(row.displayName);
  if (fullName && displayName) {
    if (fullName === displayName) {
      return { row, confidence: "medium", reason: "fuzzy" };
    }
    const d = levenshtein(fullName, displayName);
    const shorter = Math.min(fullName.length, displayName.length);
    if (shorter >= 5 && d <= 2) {
      return { row, confidence: "weak", reason: "fuzzy" };
    }
  }

  return { row, confidence: "none", reason: null };
}

// ---------------------------------------------------------------------------
// Candidate ranking + auto-link guard
// ---------------------------------------------------------------------------

const CONFIDENCE_RANK: Record<MatchConfidence, number> = {
  strong: 3,
  medium: 2,
  weak: 1,
  none: 0,
};

/**
 * A row is claimable by THIS user only if it isn't already owned by
 * someone else. (Status is checked separately for auto-link.)
 */
function isClaimableBy(row: MatchRow, clerkUserId: string): boolean {
  if (row.matchedClerkUserId && row.matchedClerkUserId !== clerkUserId) return false;
  return true;
}

/**
 * All rows that match the user at all, minus rows owned by another
 * user, sorted strongest first.
 */
export function rankCandidates(input: MatchInput, rows: MatchRow[]): MatchResult[] {
  return rows
    .map((row) => classifyMatch(input, row))
    .filter((m) => m.confidence !== "none")
    .filter((m) => isClaimableBy(m.row, input.clerkUserId))
    .sort((a, b) => CONFIDENCE_RANK[b.confidence] - CONFIDENCE_RANK[a.confidence]);
}

/** Rows eligible for auto-link must be unclaimed (or already this user's). */
function isAutoLinkableStatus(row: MatchRow, clerkUserId: string): boolean {
  if (row.status === "duplicate" || row.status === "inactive") return false;
  if (row.status === "claimed" && row.matchedClerkUserId !== clerkUserId) return false;
  if (row.status === "needs_review") return false;
  return true; // "unclaimed" (or already this user's "claimed")
}

/**
 * Returns the single strong, auto-linkable candidate — or null when
 * there are zero or MORE THAN ONE (ambiguous ⇒ must go through claim).
 */
export function pickAutoLink(input: MatchInput, rows: MatchRow[]): MatchResult | null {
  const strong = rankCandidates(input, rows).filter(
    (m) => m.confidence === "strong" && isAutoLinkableStatus(m.row, input.clerkUserId),
  );
  return strong.length === 1 ? strong[0] : null;
}

// ---------------------------------------------------------------------------
// Onboarding link-state derivation
// ---------------------------------------------------------------------------

export type LinkState =
  | "unknown"
  | "checking"
  | "manual_profile"
  | "auto_link_available"
  | "claim_candidates"
  | "pending_claim"
  | "already_linked"
  | "claim_rejected"
  | "error";

export interface DeriveLinkStateArgs {
  linkedRow?: MatchRow | null;
  pendingClaim?: boolean;
  rejectedClaim?: boolean;
  autoLinkRow?: MatchRow | null;
  candidates?: MatchResult[];
}

/** Pure precedence: linked > pending > auto-link > candidates > rejected > manual. */
export function deriveLinkState(args: DeriveLinkStateArgs): LinkState {
  if (args.linkedRow) return "already_linked";
  if (args.pendingClaim) return "pending_claim";
  if (args.autoLinkRow) return "auto_link_available";
  if (args.candidates && args.candidates.length > 0) return "claim_candidates";
  if (args.rejectedClaim) return "claim_rejected";
  return "manual_profile";
}

// ---------------------------------------------------------------------------
// Link-flow state machine
// ---------------------------------------------------------------------------

export type LinkEvent =
  | { type: "load_status" }
  | { type: "found_strong_match" }
  | { type: "found_candidates" }
  | { type: "no_match" }
  | { type: "connect_match" }
  | { type: "connect_success" }
  | { type: "connect_failed" }
  | { type: "request_claim" }
  | { type: "claim_pending" }
  | { type: "claim_approved" }
  | { type: "claim_rejected" }
  | { type: "manual_continue" };

export type LinkTransitionResult =
  | { ok: true; state: LinkState }
  | { ok: false; state: LinkState; reason: string };

const LINK_TRANSITIONS: Record<LinkState, Partial<Record<LinkEvent["type"], LinkState>>> = {
  unknown: { load_status: "checking" },
  checking: {
    found_strong_match: "auto_link_available",
    found_candidates: "claim_candidates",
    no_match: "manual_profile",
    connect_success: "already_linked",
    connect_failed: "error",
  },
  auto_link_available: {
    connect_match: "checking",
    connect_success: "already_linked",
    connect_failed: "error",
    request_claim: "pending_claim",
    manual_continue: "manual_profile",
  },
  claim_candidates: {
    request_claim: "pending_claim",
    manual_continue: "manual_profile",
    no_match: "manual_profile",
  },
  pending_claim: {
    claim_approved: "already_linked",
    claim_rejected: "claim_rejected",
    manual_continue: "manual_profile",
  },
  already_linked: {},
  claim_rejected: { manual_continue: "manual_profile", request_claim: "pending_claim" },
  manual_profile: { load_status: "checking" },
  error: { load_status: "checking", manual_continue: "manual_profile" },
};

/** Pure transition; invalid (state, event) pairs are rejected. */
export function linkTransition(state: LinkState, event: LinkEvent): LinkTransitionResult {
  const next = LINK_TRANSITIONS[state]?.[event.type];
  if (!next) {
    return { ok: false, state, reason: `Transition "${event.type}" tidak valid dari "${state}".` };
  }
  return { ok: true, state: next };
}

// ---------------------------------------------------------------------------
// Role / rank normalization (imported free-text → profile enum)
// ---------------------------------------------------------------------------

const PROFILE_ROLES = ["EXP", "Mid", "Jungle", "Gold", "Roam"] as const;
const PROFILE_RANKS = [
  "Warrior",
  "Elite",
  "Master",
  "Grandmaster",
  "Epic",
  "Legend",
  "Mythic",
  "Mythical Honor",
  "Mythical Glory",
  "Mythical Immortal",
] as const;

export type ProfileRole = (typeof PROFILE_ROLES)[number];
export type ProfileRank = (typeof PROFILE_RANKS)[number];

/** Map common MLBB role spellings to the profile enum, else undefined. */
export function normalizeRole(raw: string | undefined): ProfileRole | undefined {
  const r = norm(raw).split(/[,/|]/)[0]?.trim() ?? "";
  if (!r) return undefined;
  if (/(^|\b)(exp|explane|explaner|offlane|fighter)/.test(r)) return "EXP";
  if (/(^|\b)(mid|midlane|mage)/.test(r)) return "Mid";
  if (/(^|\b)(jungle|jungler|jgl|hunter)/.test(r)) return "Jungle";
  if (/(^|\b)(gold|goldlane|marksman|mm|adc)/.test(r)) return "Gold";
  if (/(^|\b)(roam|roamer|support|tank|sup)/.test(r)) return "Roam";
  return undefined;
}

/** Map common rank spellings to the profile enum, else undefined.
 *  Order matters: check the most specific tiers first so "grandmaster"
 *  doesn't fall into "master", and "mythical glory" not into "mythic". */
export function normalizeRank(raw: string | undefined): ProfileRank | undefined {
  const r = norm(raw);
  if (!r) return undefined;
  if (r.includes("immortal")) return "Mythical Immortal";
  if (r.includes("glory")) return "Mythical Glory";
  if (r.includes("honor") || r.includes("honour")) return "Mythical Honor";
  if (r.includes("mythic")) return "Mythic";
  if (r.includes("grandmaster")) return "Grandmaster";
  if (r.includes("legend")) return "Legend";
  if (r.includes("epic")) return "Epic";
  if (r.includes("master")) return "Master";
  if (r.includes("elite")) return "Elite";
  if (r.includes("warrior")) return "Warrior";
  return undefined;
}

// ---------------------------------------------------------------------------
// Profile prefill mapping
// ---------------------------------------------------------------------------

export interface ProfilePrefill {
  whatsappName?: string;
  ingameNickname?: string;
  mobileLegendId?: string;
  mainRole?: ProfileRole;
  currentRank?: ProfileRank;
}

/**
 * Derive profile prefill from an imported row. Role/rank are only
 * included when they normalize to a valid enum (else the form keeps
 * requiring them). Nickname falls back to plpUsername.
 */
export function mapRowToProfilePrefill(row: MatchRow): ProfilePrefill {
  const prefill: ProfilePrefill = {};
  if (row.displayName?.trim()) prefill.whatsappName = row.displayName.trim();
  const nickname = row.mlbbNickname?.trim() || row.plpUsername?.trim();
  if (nickname) prefill.ingameNickname = nickname;
  if (row.mlbbId?.trim()) prefill.mobileLegendId = row.mlbbId.trim();
  const role = normalizeRole(row.role);
  if (role) prefill.mainRole = role;
  const rank = normalizeRank(row.rank);
  if (rank) prefill.currentRank = rank;
  return prefill;
}

// ---------------------------------------------------------------------------
// Safety gate — detect production Convex deployment from .env text
// ---------------------------------------------------------------------------

/**
 * Returns true when the ACTIVE (uncommented) `CONVEX_DEPLOYMENT` line
 * targets a `prod:` deployment. Commented lines are ignored. Used to
 * BLOCK `convex dev/deploy` and `git push` against production.
 */
export function isProductionConvexDeployment(envFileText: string): boolean {
  for (const rawLine of envFileText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const match = line.match(/^CONVEX_DEPLOYMENT\s*=\s*(\S+)/);
    if (!match) continue;
    return match[1].startsWith("prod:");
  }
  return false;
}

// ---------------------------------------------------------------------------
// Email masking (never expose full email of a candidate row)
// ---------------------------------------------------------------------------

/** "budi@mail.com" → "b***@mail.com". Non-emails returned unchanged. */
export function maskEmail(email: string): string {
  if (!email) return "";
  const at = email.indexOf("@");
  if (at <= 0) return email;
  const local = email.slice(0, at);
  const domain = email.slice(at);
  return `${local[0]}***${domain}`;
}

// ---------------------------------------------------------------------------
// No-show contact readiness (PREP ONLY — the alert workflow is NOT built
// yet). Given whether a player has a linked app account with a live push
// subscription and an imported WhatsApp number, decide how an admin would
// reach a no-show player: in-app push first, else manual WhatsApp, else
// nothing. Pure + testable so the future workflow can rely on it.
// ---------------------------------------------------------------------------

export type NoShowContactMethod = "push" | "whatsapp" | "none";

export interface NoShowContactInput {
  hasPushSubscription?: boolean;
  whatsappPhone?: string | null;
}

export interface NoShowContactPlan {
  method: NoShowContactMethod;
  /** wa.me deep link when the WhatsApp fallback is used. */
  waMeUrl?: string;
}

/** Digits only; leading 0 → 62 (Indonesia), matching member-import. */
function normalizeWhatsappDigits(raw: string | null | undefined): string {
  let digits = String(raw ?? "").replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) digits = "62" + digits.slice(1);
  return digits;
}

export function getNoShowContactPlan(input: NoShowContactInput): NoShowContactPlan {
  if (input.hasPushSubscription) return { method: "push" };
  const digits = normalizeWhatsappDigits(input.whatsappPhone);
  if (digits) return { method: "whatsapp", waMeUrl: `https://wa.me/${digits}` };
  return { method: "none" };
}
