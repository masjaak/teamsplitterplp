const PUBLIC_MEDIA = "https://plp-public-landing-assets.palevvi-bfg.workers.dev";
const OFFLINE_ROUTE_SMOKE_IMAGE =
  "data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20viewBox=%220%200%201%201%22/%3E";

export function publicLandingAssetUrl(slotKey: string, routeSmokeMode?: string): string {
  // The offline fixture must not make network requests outside its loopback sandbox.
  if (routeSmokeMode === "offline-fixture") return OFFLINE_ROUTE_SMOKE_IMAGE;
  return `${PUBLIC_MEDIA}/${slotKey}.webp`;
}
