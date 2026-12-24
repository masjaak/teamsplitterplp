// Deterministic member-experience resolver.
//
// Single source of truth for the question: "what does this member see?"
// given (a) whether they are authenticated and (b) the resolution state of
// the canonical profile query (`profiles.getMyProfile`).
//
// CRITICAL ROUTING RULE (regression contract, see member-experience.test.ts):
//   A transient failure to load the canonical profile (loading, skipped,
//   socket reconnect, auth handoff, or a server/query error) must NEVER be
//   collapsed into "registration required". Only a CONFIRMED backend `null`
//   profile resolves to the registration (create) form.
//
// Pure — no I/O. The caller (route gate) owns the navigation side effect.

export type ResolverProfile = {
  memberStatus?: string | null;
  moderationStatus?: string | null;
};

export type ProfileResolution =
  | { state: "loading" }
  | { state: "error" }
  | { state: "absent" }
  | { state: "present"; profile: ResolverProfile };

export type MemberExperience =
  | "loading"
  | "error"
  | "sign_in"
  | "registration"
  | "needs_update"
  | "pending_review"
  | "verified_member"
  | "blocked";

const BLOCKED_STATES = new Set(["rejected", "banned"]);

function canonicalStatus(profile: ResolverProfile): string | null {
  if (profile.moderationStatus === "blocked") return "banned";
  return profile.memberStatus ?? null;
}

export function resolveMemberExperience(input: {
  authenticated: boolean;
  resolution: ProfileResolution;
}): MemberExperience {
  if (!input.authenticated) return "sign_in";

  switch (input.resolution.state) {
    case "loading":
      return "loading";
    case "error":
      return "error";
    case "absent":
      // A CONFIRMED backend `null` profile is the ONLY state that means
      // "brand-new member, must register". Never reach here from any of the
      // transient states above.
      return "registration";
    case "present": {
      const status = canonicalStatus(input.resolution.profile);
      if (status === "verified_member") return "verified_member";
      if (BLOCKED_STATES.has(status ?? "")) return "blocked";
      if (status === "pending_review") return "pending_review";
      // present profile with no verified/pending/blocked status (missing,
      // legacy, or needs_review) → the profile UPDATE experience, never a
      // fresh create-form registration.
      return "needs_update";
    }
  }
}

export type RegistrationRouteAccess = "allowed" | "redirect" | "wait";

/**
 * Whether a signed-in member may sit on `/complete-profile`.
 *
 * Only genuinely-incomplete members (regression path: expected to create, or
 * needs an update) may use the route. a member who already holds a canonical
 * `pending_review` / `verified` / `blocked` state must never be handed a
 * (re-)registration form — route them to their canonical destination.
 *
 * `loading` / `error` / `sign_in` are not decisions yet: wait in place. Answering them with
 * "redirect" bounced every new member between `/complete-profile` and `/home` forever.
 */
export function resolveCompleteProfileRouteAccess(
  experience: MemberExperience,
): RegistrationRouteAccess {
  switch (experience) {
    case "registration":
    case "needs_update":
      return "allowed";
    case "pending_review":
    case "verified_member":
    case "blocked":
      return "redirect";
    case "loading":
    case "error":
    case "sign_in":
      return "wait";
  }
}
