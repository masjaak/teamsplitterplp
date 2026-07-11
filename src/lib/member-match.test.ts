// TDD (red → green) for Phase 2 account ↔ imported-member matching.
//
// All pure: no Convex, no DOM. The Convex query/mutation layer and the
// onboarding UI wire these helpers, but the matching rules, state
// derivation, the link-flow state machine, profile prefill mapping, and
// the production-Convex safety guard are pinned here.

import { describe, it, expect } from "vitest";
import {
  classifyMatch,
  rankCandidates,
  pickAutoLink,
  normalizeMlbbId,
  getNoShowContactPlan,
  deriveLinkState,
  linkTransition,
  mapRowToProfilePrefill,
  normalizeRole,
  normalizeRank,
  isProductionConvexDeployment,
  maskEmail,
  type MatchInput,
  type MatchRow,
} from "./member-match";

const baseInput: MatchInput = {
  clerkUserId: "user_1",
  email: "budi@mail.com",
  username: "budi",
  fullName: "Budi Santoso",
};

function row(overrides: Partial<MatchRow>): MatchRow {
  return {
    id: "row_1",
    status: "unclaimed",
    ...overrides,
  };
}

describe("classifyMatch", () => {
  it("strong on exact verified email", () => {
    const r = classifyMatch(baseInput, row({ email: "BUDI@mail.com" }));
    expect(r.confidence).toBe("strong");
    expect(r.reason).toBe("email");
  });

  it("medium on exact Clerk username (never auto-claims alone)", () => {
    // Usernames can collide → username-only is a review candidate, not
    // a strong auto-link.
    const r = classifyMatch({ ...baseInput, email: undefined }, row({ plpUsername: "Budi" }));
    expect(r.confidence).toBe("medium");
    expect(r.reason).toBe("username");
  });

  it("strong on exact MLBB ID (from profile)", () => {
    const r = classifyMatch(
      { ...baseInput, email: undefined, profileMlbbId: "12345678" },
      row({ mlbbId: "12345678" }),
    );
    expect(r.confidence).toBe("strong");
    expect(r.reason).toBe("mlbbId");
  });

  it("MLBB ID beats email (MLBB ID is the primary key)", () => {
    const r = classifyMatch(
      { ...baseInput, profileMlbbId: "12345678" },
      row({ email: "budi@mail.com", mlbbId: "12345678" }),
    );
    expect(r.confidence).toBe("strong");
    expect(r.reason).toBe("mlbbId");
  });

  it("matches MLBB ID across zone/server formatting", () => {
    const r = classifyMatch(
      { clerkUserId: "u", profileMlbbId: "28844695" },
      row({ mlbbId: "28844695 (1234)" }),
    );
    expect(r.confidence).toBe("strong");
    expect(r.reason).toBe("mlbbId");
  });

  it("medium on exact MLBB nickname only", () => {
    const r = classifyMatch(
      { clerkUserId: "u", profileNickname: "BedebahJr" },
      row({ mlbbNickname: "bedebahjr" }),
    );
    expect(r.confidence).toBe("medium");
    expect(r.reason).toBe("nickname");
  });

  it("weak on fuzzy displayName ~ fullName only", () => {
    const r = classifyMatch(
      { clerkUserId: "u", fullName: "Budi Santoso" },
      row({ displayName: "Budi Santosa" }),
    );
    expect(["weak", "medium"]).toContain(r.confidence);
    expect(r.reason).toBe("fuzzy");
  });

  it("none when nothing matches", () => {
    const r = classifyMatch(baseInput, row({ email: "lain@mail.com", plpUsername: "x" }));
    expect(r.confidence).toBe("none");
    expect(r.reason).toBeNull();
  });

  it("email beats nickname (priority)", () => {
    const r = classifyMatch(
      { ...baseInput, profileNickname: "budi" },
      row({ email: "budi@mail.com", mlbbNickname: "budi" }),
    );
    expect(r.reason).toBe("email");
  });
});

describe("rankCandidates", () => {
  it("drops non-matches and rows claimed by another user", () => {
    const rows: MatchRow[] = [
      row({ id: "a", email: "budi@mail.com" }),
      row({ id: "b", email: "other@mail.com" }), // no match
      row({ id: "c", email: "budi@mail.com", status: "claimed", matchedClerkUserId: "user_2" }), // claimed by other
    ];
    const ranked = rankCandidates(baseInput, rows);
    const ids = ranked.map((m) => m.row.id);
    expect(ids).toContain("a");
    expect(ids).not.toContain("b");
    expect(ids).not.toContain("c");
  });

  it("keeps a row already linked to the SAME user", () => {
    const rows: MatchRow[] = [
      row({ id: "a", email: "budi@mail.com", status: "claimed", matchedClerkUserId: "user_1" }),
    ];
    const ranked = rankCandidates(baseInput, rows);
    expect(ranked.map((m) => m.row.id)).toContain("a");
  });

  it("sorts strong before medium before weak", () => {
    const rows: MatchRow[] = [
      row({ id: "weak", displayName: "Budi Santoso" }),
      row({ id: "strong", email: "budi@mail.com" }),
      row({ id: "medium", mlbbNickname: "budi" }),
    ];
    const ranked = rankCandidates({ ...baseInput, profileNickname: "budi" }, rows);
    expect(ranked[0].row.id).toBe("strong");
  });
});

describe("pickAutoLink", () => {
  it("returns the single strong unclaimed candidate", () => {
    const rows: MatchRow[] = [row({ id: "a", email: "budi@mail.com" })];
    const picked = pickAutoLink(baseInput, rows);
    expect(picked?.row.id).toBe("a");
  });

  it("returns null when two strong candidates exist (ambiguous)", () => {
    const rows: MatchRow[] = [
      row({ id: "a", email: "budi@mail.com" }),
      row({ id: "b", email: "budi@mail.com" }),
    ];
    expect(pickAutoLink(baseInput, rows)).toBeNull();
  });

  it("does not auto-link a duplicate row", () => {
    const rows: MatchRow[] = [row({ id: "a", email: "budi@mail.com", status: "duplicate" })];
    expect(pickAutoLink(baseInput, rows)).toBeNull();
  });

  it("does not auto-link an inactive row", () => {
    const rows: MatchRow[] = [row({ id: "a", email: "budi@mail.com", status: "inactive" })];
    expect(pickAutoLink(baseInput, rows)).toBeNull();
  });

  it("does not auto-link a row claimed by another user", () => {
    const rows: MatchRow[] = [
      row({ id: "a", email: "budi@mail.com", status: "claimed", matchedClerkUserId: "user_2" }),
    ];
    expect(pickAutoLink(baseInput, rows)).toBeNull();
  });

  it("does not auto-link a medium-only candidate", () => {
    const rows: MatchRow[] = [row({ id: "a", mlbbNickname: "budi" })];
    expect(
      pickAutoLink({ ...baseInput, email: undefined, profileNickname: "budi" }, rows),
    ).toBeNull();
  });

  it("does not auto-link a username-only candidate (usernames can collide)", () => {
    const rows: MatchRow[] = [row({ id: "a", plpUsername: "budi" })];
    expect(
      pickAutoLink({ clerkUserId: "user_1", username: "budi" }, rows),
    ).toBeNull();
  });

  it("auto-links on MLBB ID when it is the only strong signal", () => {
    const rows: MatchRow[] = [row({ id: "a", mlbbId: "28844695" })];
    const picked = pickAutoLink(
      { clerkUserId: "user_1", profileMlbbId: "28844695" },
      rows,
    );
    expect(picked?.row.id).toBe("a");
  });
});

describe("deriveLinkState", () => {
  it("already_linked wins", () => {
    expect(
      deriveLinkState({
        linkedRow: row({ id: "a" }),
        pendingClaim: true,
        autoLinkRow: row({ id: "b" }),
        candidates: [],
      }),
    ).toBe("already_linked");
  });

  it("pending_claim next", () => {
    expect(deriveLinkState({ pendingClaim: true, autoLinkRow: row({}), candidates: [] })).toBe(
      "pending_claim",
    );
  });

  it("auto_link_available when a strong pick exists", () => {
    expect(deriveLinkState({ autoLinkRow: row({}), candidates: [] })).toBe("auto_link_available");
  });

  it("claim_candidates when candidates but no auto-pick", () => {
    expect(
      deriveLinkState({ candidates: [{ row: row({}), confidence: "medium", reason: "nickname" }] }),
    ).toBe("claim_candidates");
  });

  it("claim_rejected when a rejected claim and no candidates", () => {
    expect(deriveLinkState({ rejectedClaim: true, candidates: [] })).toBe("claim_rejected");
  });

  it("manual_profile when nothing matches", () => {
    expect(deriveLinkState({ candidates: [] })).toBe("manual_profile");
  });
});

describe("linkTransition (state machine)", () => {
  it("happy path strong → connected", () => {
    let s = linkTransition("checking", { type: "found_strong_match" });
    expect(s.state).toBe("auto_link_available");
    s = linkTransition(s.state, { type: "connect_match" });
    expect(s.state).toBe("checking"); // re-checks after connect
    s = linkTransition("auto_link_available", { type: "connect_success" });
    expect(s.state).toBe("already_linked");
  });

  it("candidates → request claim → pending", () => {
    let s = linkTransition("checking", { type: "found_candidates" });
    expect(s.state).toBe("claim_candidates");
    s = linkTransition(s.state, { type: "request_claim" });
    expect(s.state).toBe("pending_claim");
  });

  it("pending → approved → already_linked; pending → rejected → claim_rejected", () => {
    expect(linkTransition("pending_claim", { type: "claim_approved" }).state).toBe(
      "already_linked",
    );
    expect(linkTransition("pending_claim", { type: "claim_rejected" }).state).toBe(
      "claim_rejected",
    );
  });

  it("no_match → manual_profile; manual_continue stays manual", () => {
    expect(linkTransition("checking", { type: "no_match" }).state).toBe("manual_profile");
    expect(linkTransition("claim_rejected", { type: "manual_continue" }).state).toBe(
      "manual_profile",
    );
  });

  it("rejects invalid transitions, keeping state", () => {
    const r = linkTransition("manual_profile", { type: "claim_approved" });
    expect(r.ok).toBe(false);
    expect(r.state).toBe("manual_profile");
  });

  it("connect_failed routes to error", () => {
    expect(linkTransition("auto_link_available", { type: "connect_failed" }).state).toBe("error");
  });
});

describe("mapRowToProfilePrefill", () => {
  it("maps fields and normalizes role/rank to profile enums", () => {
    const p = mapRowToProfilePrefill(
      row({
        displayName: "Budi Santoso",
        mlbbNickname: "BedebahJr",
        mlbbId: "12345678",
        role: "Roamer, Jungler",
        rank: "Mythical Glory",
      }),
    );
    expect(p.whatsappName).toBe("Budi Santoso");
    expect(p.ingameNickname).toBe("BedebahJr");
    expect(p.mobileLegendId).toBe("12345678");
    expect(p.mainRole).toBe("Roam");
    expect(p.currentRank).toBe("Mythical Glory");
  });

  it("falls back nickname to plpUsername and omits unmappable role/rank", () => {
    const p = mapRowToProfilePrefill(row({ plpUsername: "budi", role: "???", rank: "???" }));
    expect(p.ingameNickname).toBe("budi");
    expect(p.mainRole).toBeUndefined();
    expect(p.currentRank).toBeUndefined();
  });
});

describe("normalizeRole / normalizeRank", () => {
  it("normalizes common role spellings", () => {
    expect(normalizeRole("Jungler")).toBe("Jungle");
    expect(normalizeRole("roam")).toBe("Roam");
    expect(normalizeRole("Mid Lane")).toBe("Mid");
    expect(normalizeRole("Gold Lane")).toBe("Gold");
    expect(normalizeRole("EXP Laner")).toBe("EXP");
    expect(normalizeRole("marksman")).toBe("Gold");
    expect(normalizeRole("support")).toBe("Roam");
    expect(normalizeRole("unknown")).toBeUndefined();
  });

  it("normalizes rank without grandmaster→master collision", () => {
    expect(normalizeRank("Grandmaster")).toBe("Grandmaster");
    expect(normalizeRank("master")).toBe("Master");
    expect(normalizeRank("Mythical Immortal")).toBe("Mythical Immortal");
    expect(normalizeRank("mythic glory")).toBe("Mythical Glory");
    expect(normalizeRank("Mythic")).toBe("Mythic");
    expect(normalizeRank("legend iv")).toBe("Legend");
    expect(normalizeRank("nonsense")).toBeUndefined();
  });
});

describe("isProductionConvexDeployment (safety gate)", () => {
  it("true when the active CONVEX_DEPLOYMENT line is prod:", () => {
    const env = [
      "# LIVE MATCH MODE",
      "CONVEX_DEPLOYMENT=prod:mellow-ermine-742",
      "# CONVEX_DEPLOYMENT=dev:exciting-goose-514",
    ].join("\n");
    expect(isProductionConvexDeployment(env)).toBe(true);
  });

  it("false when the active line is dev:", () => {
    const env = [
      "# CONVEX_DEPLOYMENT=prod:mellow-ermine-742",
      "CONVEX_DEPLOYMENT=dev:exciting-goose-514",
    ].join("\n");
    expect(isProductionConvexDeployment(env)).toBe(false);
  });

  it("ignores commented prod lines", () => {
    expect(isProductionConvexDeployment("#CONVEX_DEPLOYMENT=prod:x")).toBe(false);
  });

  it("false when not set", () => {
    expect(isProductionConvexDeployment("FOO=bar")).toBe(false);
  });
});

describe("maskEmail", () => {
  it("masks the local part", () => {
    expect(maskEmail("budi@mail.com")).toBe("b***@mail.com");
  });
  it("handles short local parts and junk safely", () => {
    expect(maskEmail("a@b.com")).toBe("a***@b.com");
    expect(maskEmail("")).toBe("");
    expect(maskEmail("notanemail")).toBe("notanemail");
  });
});

describe("normalizeMlbbId", () => {
  it("keeps a plain numeric id", () => {
    expect(normalizeMlbbId("28844695")).toEqual({ id: "28844695", zone: null });
  });

  it("splits id and zone with parentheses", () => {
    expect(normalizeMlbbId("28844695 (1234)")).toEqual({ id: "28844695", zone: "1234" });
    expect(normalizeMlbbId("28844695(1234)")).toEqual({ id: "28844695", zone: "1234" });
  });

  it("splits id and zone with a dash separator", () => {
    expect(normalizeMlbbId("28844695 - 1234")).toEqual({ id: "28844695", zone: "1234" });
  });

  it("trims surrounding whitespace", () => {
    expect(normalizeMlbbId("  28844695  ")).toEqual({ id: "28844695", zone: null });
  });

  it("returns empty id for blank / undefined / non-numeric", () => {
    expect(normalizeMlbbId("")).toEqual({ id: "", zone: null });
    expect(normalizeMlbbId(undefined)).toEqual({ id: "", zone: null });
    expect(normalizeMlbbId("   ")).toEqual({ id: "", zone: null });
    expect(normalizeMlbbId("abc")).toEqual({ id: "", zone: null });
  });
});

describe("getNoShowContactPlan (no-show readiness)", () => {
  it("prefers in-app push when a subscription exists", () => {
    expect(
      getNoShowContactPlan({ hasPushSubscription: true, whatsappPhone: "08123456789" }),
    ).toEqual({ method: "push" });
  });

  it("falls back to WhatsApp wa.me link when no push subscription", () => {
    expect(getNoShowContactPlan({ whatsappPhone: "08123456789" })).toEqual({
      method: "whatsapp",
      waMeUrl: "https://wa.me/628123456789",
    });
  });

  it("returns none when neither push nor phone is available", () => {
    expect(getNoShowContactPlan({})).toEqual({ method: "none" });
    expect(getNoShowContactPlan({ whatsappPhone: "" })).toEqual({ method: "none" });
  });
});
