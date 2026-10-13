export function isTournamentDetailPath(pathname: string): boolean {
  const match = pathname.match(/^\/admin\/tournaments\/([^/]+)$/);
  return Boolean(match && match[1] !== "new");
}
