/**
 * PLP public landing images served from private R2 with a fixed allowlist of slot names.
 * A slot serves the image published in Admin -> Landing Assets when that record is active
 * and was updated after PUBLISHED_AFTER; otherwise (or on any lookup failure) it serves
 * the verified fallback object below, so deploying this worker changes no live artwork.
 * Never expose R2's bucket-wide r2.dev URL or private member uploads.
 * Each key below is a verified Nov-17 landing image web derivative.
 */
const ASSETS = Object.freeze({
  "app_preview_visual.webp": "convex/kg229cggjzdzabss2z244rbmhn8abjar",
  "community_visual.webp": "convex/kg201qvpgkjay8z44h0h3ttk518abs7s",
  "hero_visual.webp": "convex/kg221rs521fp755jn0eyfe2y4d8abejh",
  "mabar_moment_visual.webp": "convex/kg2aznak6853j4cxaj5ww3ma2d8absr2",
  "tournament_visual.webp": "convex/kg29ghmj71n45gk2e3f1mfcec98ab8m0",
  "upcoming_event_charity_match.webp": "convex/kg2ay4ttmf6g9e16kx0gzr87jd8aavb2",
  "upcoming_event_perang_bintang.webp": "convex/kg26g674bqxbq2dd8st7n30pc58aay1s",
});
// Worker release cutoff: only admin publications after this replace the verified artwork.
export const PUBLISHED_AFTER = Date.parse("2026-11-30T00:00:00Z");
const STORAGE_ID = /^[a-z0-9]{20,64}$/;
const LOOKUP_TTL_SECONDS = 60;

async function runtimeQuery(env, path) {
  const response = await fetch(`${env.RUNTIME_URL}/api/query`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: env.RUNTIME_PUBLISHABLE_KEY ?? "" },
    body: JSON.stringify({ path, args: [{}] }),
    cf: { cacheTtl: LOOKUP_TTL_SECONDS, cacheEverything: true },
  });
  if (!response.ok) return [];
  const payload = await response.json();
  return Array.isArray(payload?.value) ? payload.value : [];
}

/** R2 key of the published image for a slot, or null to use the verified fallback. */
async function publishedKey(env, slotKey) {
  if (!env.RUNTIME_URL) return null;
  try {
    const upcoming = slotKey.startsWith("upcoming_event_");
    const rows = await runtimeQuery(
      env,
      upcoming ? "landingAssets:listUpcomingEventPublic" : "landingAssets:listPublic",
    );
    const row = rows.find((item) => (upcoming ? item.slideKey : item.slotKey) === slotKey);
    const imageUrl = upcoming ? row?.desktopImageUrl : row?.active ? row.imageUrl : null;
    // Slots: imageUploadedAt changes only on a real upload (a toggle or text edit bumps updatedAt).
    const publishedAt = upcoming ? row?.updatedAt : row?.imageUploadedAt;
    if (!imageUrl || !(Number(publishedAt) > PUBLISHED_AFTER)) return null;
    const id = new URL(imageUrl).pathname.replace(/^\//, "");
    return STORAGE_ID.test(id) ? `convex/${id}` : null;
  } catch {
    return null;
  }
}

const security = {
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "cross-origin",
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "public,max-age=300,s-maxage=300",
};
export default {
  async fetch(request, env) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { ...security, Allow: "GET, HEAD" } });
    }
    const url = new URL(request.url);
    if (url.search || url.hash || url.pathname.includes("//")) {
      return new Response(null, { status: 404, headers: security });
    }
    const filename = url.pathname.replace(/^\//, "");
    if (!Object.hasOwn(ASSETS, filename)) {
      return new Response(null, { status: 404, headers: security });
    }
    const published = await publishedKey(env, filename.replace(/\.webp$/, ""));
    const replacement = published ? await env.PUBLIC_LANDING_R2.get(published) : null;
    const object = replacement ?? (await env.PUBLIC_LANDING_R2.get(ASSETS[filename]));
    if (!object) return new Response(null, { status: 404, headers: security });
    const headers = new Headers(security);
    headers.set("Content-Type", replacement?.httpMetadata?.contentType ?? "image/webp");
    headers.set("Content-Length", String(object.size));
    if (object.httpEtag) headers.set("ETag", object.httpEtag);
    if (request.method === "HEAD") return new Response(null, { headers });
    return new Response(object.body, { status: 200, headers });
  },
};
