const roomCode = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;
const exactRoutes = new Set(["/", "/home", "/member/home", "/upcoming-event", "/profile"]);

export function hasUnsafeControlCharacter(value: string) {
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code <= 31 || (code >= 127 && code <= 159)) return true;
  }
  return false;
}

function matchesRoute(pathname: string) {
  if (exactRoutes.has(pathname) || pathname === "/room") return true;
  const segments = pathname.split("/").slice(1);
  return (
    segments[0] === "room" &&
    roomCode.test(segments[1] ?? "") &&
    (segments.length === 2 || (segments.length === 3 && segments[2] === "bracket"))
  );
}

export function normalizeAnnouncementRoute(
  input: string | undefined,
  configuredOrigin: string,
): string | null {
  const raw = input?.trim();
  if (!raw || raw.length > 500 || raw.startsWith("//")) return null;
  if (!raw.startsWith("/") && !/^https?:\/\//i.test(raw)) return null;

  try {
    const origin = new URL(configuredOrigin);
    const url = new URL(raw, origin);
    if (
      url.origin !== origin.origin ||
      url.username ||
      url.password ||
      (origin.protocol === "https:" && url.protocol !== "https:")
    ) {
      return null;
    }

    const decodedPath = decodeURIComponent(url.pathname);
    const segments = decodedPath.split("/").slice(1);
    if (
      segments.some(
        (segment) =>
          segment === "." ||
          segment === ".." ||
          segment.includes("/") ||
          segment.includes("\\") ||
          hasUnsafeControlCharacter(segment),
      ) ||
      !matchesRoute(decodedPath)
    ) {
      return null;
    }

    return `${decodedPath}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

export function isAnnouncementRouteForVerifiedMember(target: string) {
  return normalizeAnnouncementRoute(target, "https://pakloginpak.web.id") !== null;
}
