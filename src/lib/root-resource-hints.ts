const PUBLIC_FONT_HINTS = [
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
] as const;

type ResourceHint = {
  rel: "preconnect" | "dns-prefetch";
  href: string;
  crossOrigin?: "anonymous" | "use-credentials";
};

type RootResourceHintInput = {
  routeSmokeMode?: string;
  convexUrl?: string;
  clerkPublishableKey?: string;
};

function trustedConvexOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.endsWith(".convex.cloud") ? url.origin : null;
  } catch {
    return null;
  }
}

function trustedClerkOrigin(
  publishableKey: string | undefined,
  routeSmokeMode: string | undefined,
): string | null {
  const match = publishableKey?.match(/^pk_(test|live)_([A-Za-z0-9_-]+)$/);
  if (!match) return null;
  try {
    const keyMode = match[1];
    const encodedHost = match[2].replaceAll("-", "+").replaceAll("_", "/");
    const host = atob(encodedHost.padEnd(Math.ceil(encodedHost.length / 4) * 4, "=")).replace(
      /\$$/,
      "",
    );
    const url = new URL(`https://${host}`);
    const developmentHost = url.hostname.endsWith(".clerk.accounts.dev");
    if (routeSmokeMode === "backend-e2e" && (keyMode !== "test" || !developmentHost)) return null;
    if (keyMode === "test" && !developmentHost) return null;
    return url.protocol === "https:" && !url.port && url.pathname === "/" ? url.origin : null;
  } catch {
    return null;
  }
}

export function getRootResourceHints({
  routeSmokeMode,
  convexUrl,
  clerkPublishableKey,
}: RootResourceHintInput) {
  if (routeSmokeMode === "offline-fixture") return [];

  const hints: ResourceHint[] = routeSmokeMode === "backend-e2e" ? [] : [...PUBLIC_FONT_HINTS];
  const clerkOrigin = trustedClerkOrigin(clerkPublishableKey, routeSmokeMode);
  const convexOrigin = trustedConvexOrigin(convexUrl);
  if (clerkOrigin) hints.push({ rel: "preconnect", href: clerkOrigin });
  if (convexOrigin) hints.push({ rel: "dns-prefetch", href: convexOrigin });
  return hints;
}

export function getRouteSmokeModeMeta(routeSmokeMode: string | undefined) {
  return routeSmokeMode === "offline-fixture" || routeSmokeMode === "backend-e2e"
    ? [{ name: "plp-route-smoke-mode", content: routeSmokeMode }]
    : [];
}
