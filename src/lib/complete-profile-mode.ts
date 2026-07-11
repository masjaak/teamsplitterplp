// Decides /complete-profile submit mode from the actual profiles-table
// query result. The bug was deciding create-vs-update from legacy
// member-database data; this keys off getMyProfile only.
//
// Convex useQuery semantics:
//   undefined  = still loading (NOT "no profile")
//   null       = resolved, no profile row
//   object     = profile exists
//
// Pure — no I/O.

export type CompleteProfileMode = "loading" | "create" | "update";

export function getCompleteProfileMode(
  profile: unknown | null | undefined,
): CompleteProfileMode {
  if (profile === undefined) return "loading";
  if (profile === null) return "create";
  return "update";
}
