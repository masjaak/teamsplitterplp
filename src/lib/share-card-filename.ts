// Pure filename builder for the downloaded PNG share card.
//
// Output: pak-login-pak-<nickname-slug>-<team-slug>.png
//
// Filesystem-safe: only [a-z0-9] and '-'. No slashes, colons,
// backslashes — defends against path-traversal-shaped nicknames.
//
// See `share-card-filename.test.ts` for fallback behavior.

function slug(s: string, fallback: string): string {
  const cleaned = s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || fallback;
}

export function buildShareCardFilename(opts: {
  nickname: string;
  teamName: string;
}): string {
  const nick = slug(opts.nickname, "player");
  const team = slug(opts.teamName, "team");
  return `pak-login-pak-${nick}-${team}.png`;
}
