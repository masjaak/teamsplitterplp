/**
 * PLP public landing images served from private R2 with a fixed allowlist.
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
const security = {
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "cross-origin",
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "public,max-age=300,s-maxage=3600",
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
    const object = await env.PUBLIC_LANDING_R2.get(ASSETS[filename]);
    if (!object) return new Response(null, { status: 404, headers: security });
    const headers = new Headers(security);
    headers.set("Content-Type", "image/webp");
    headers.set("Content-Length", String(object.size));
    if (object.httpEtag) headers.set("ETag", object.httpEtag);
    if (request.method === "HEAD") return new Response(null, { headers });
    return new Response(object.body, { status: 200, headers });
  },
};
