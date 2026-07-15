export const CRITICAL_ROUTES = [
  "/",
  "/sign-in",
  "/sign-up",
  "/home",
  "/profile",
  "/history",
  "/admin",
  "/admin/member-verification",
  "/admin/review-approval",
  "/admin/community-settings",
  "/admin/landing-assets",
];

export const FATAL_COPY_MARKERS = [
  "Halaman ini lagi ada kendala",
  "Data gagal dimuat",
  "This page didn't load",
  "Missing Convex environment variable",
  "Missing Clerk environment variable",
  "Konfigurasi aplikasi belum lengkap",
];

export function redactDiagnostic(value) {
  return String(value)
    .replace(/Bearer\s+[A-Za-z0-9._~+\/-]+/gi, "Bearer [REDACTED]")
    .replace(/(authorization|token|session|cookie)(\s*[:=]\s*)[^\s,;]+/gi, "$1$2[REDACTED]")
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[REDACTED_JWT]");
}

export function evaluateRouteHealth({ route, text, hydrated, events, navigationCount }) {
  const failures = [];
  const marker = FATAL_COPY_MARKERS.find((candidate) => text.includes(candidate));
  if (marker) failures.push(`rendered fatal copy: "${marker}"`);
  if (!text.trim()) failures.push("rendered a blank page");
  if (!hydrated) failures.push("did not finish client hydration");
  if (navigationCount > 10) failures.push(`possible redirect loop (${navigationCount} navigations)`);
  for (const event of events) failures.push(redactDiagnostic(event));
  return failures.map((failure) => `${route}: ${failure}`);
}

export function isFailedResourceEvent(params) {
  if (params.canceled || params.errorText === "net::ERR_ABORTED") return false;
  return true;
}

export function formatConsoleArguments(args = []) {
  return args
    .map((arg) => {
      if (typeof arg.value === "string") return arg.value;
      if (arg.value !== undefined) return JSON.stringify(arg.value);
      return arg.description ?? arg.type ?? "unknown console value";
    })
    .join(" ");
}
