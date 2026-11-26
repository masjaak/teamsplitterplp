// Vercel Edge Middleware — room-specific Open Graph injection.
//
// WHY THIS EXISTS
//
// The homepage is prerendered in index.html; application routes use
// `dist/client/_shell.html`, which carries the global OG meta from
// `src/routes/__root.tsx`. WhatsApp / Discord / Twitter crawlers
// don't execute JS, so they only ever see the homepage's OG when a
// user shares a `/room/<code>` link.
//
// This middleware intercepts `/room/<code>` (and `/room/<code>/...`)
// requests at the Edge, fetches the static `_shell.html`, queries
// Convex for the actual room state, and rewrites the OG-related
// meta tags before returning the response. Crawlers see room-
// specific previews; humans get the same SPA shell as before, just
// with the right meta tags pre-populated for the route they land on.
//
// IMPLEMENTATION CONTRACT
//
//   matcher       : "/room/:path*" (Vercel-style)
//   runtime       : Edge (V8 isolate, fetch-only)
//   side effects  : 1 internal fetch of /_shell.html, 1-3 Convex
//                   queries (cached on Vercel's Edge for 60s).
//   data sources  : Convex via ConvexHttpClient, server-side env
//                   var CONVEX_URL (NOT VITE_CONVEX_URL — that
//                   only exists in the browser bundle).
//   failure mode  : on ANY error, returns the unmodified
//                   SPA shell. Never blocks the user.
//
// WHATSAPP CACHING
//
// Once a URL has been fetched by WhatsApp's crawler, the preview is
// cached for 7+ days. Status changes (Open → Closed → Finished)
// won't refresh the preview until cache expiry. Acceptable for
// internal mabar use.

import { PlpRuntimeClient } from "./src/lib/plp-runtime-client";
import { api } from "./convex/_generated/api";

export const config = {
  // Match /room/<code> + sub-paths AND specific static pages that
  // need their own OG preview (currently just /distribution-map).
  // Vercel Edge supports an array of matchers, evaluated independently.
  matcher: ["/room/:path*", "/distribution-map"],
};

const FALLBACK_TITLE = "Pak Login Pak Team Splitter";
const FALLBACK_DESC =
  "Tool mabar untuk daftar, split team, lihat roster, dan share hasil ke WhatsApp.";
const ROOT_OG_IMAGE = "/og-image.png";

// Per-room static OG overrides — kept as an emergency hardcoded
// fallback for cases where admin upload via Convex storage isn't
// possible (e.g. backfilling a room before the schema migration
// shipped). Empty by default — admin uploads via the dashboard
// are the canonical source of truth, resolved server-side by
// `getRoomByCode` and consumed below as `room.ogImageUrl`. To force
// WhatsApp / Discord to refresh after an upload, share the link
// with a `?v=N` cache-buster bumped to a fresh value.
type RoomOgOverride = {
  title?: string;
  description?: string;
  image?: string;
};
const ROOM_OG_OVERRIDES: Record<string, RoomOgOverride> = {};

// Static-page OG overrides for routes outside `/room/<code>`. Keys are
// the full path (lowercase). When a request matches one of these,
// the middleware rewrites the shell's OG tags from this entry — no
// Convex query, no room lookup. Used for promo / dashboard pages
// that aren't tied to a specific mabar room.
type StaticPageOg = {
  title: string;
  description: string;
  image: string;
  /** Override the static `og:image:width` / `og:image:height` meta
   *  tags when the page's image isn't the canonical 1200×630. Both
   *  must be provided together. Crawlers use these to allocate the
   *  preview slot before the image actually downloads — wrong values
   *  → letterboxes / cropping at render time. */
  imageWidth?: number;
  imageHeight?: number;
};
const STATIC_PAGE_OG: Record<string, StaticPageOg> = {
  "/distribution-map": {
    title: "Distribution Map · Pak Login Pak",
    description:
      "Lihat sebaran komunitas Pak Login Pak di seluruh Indonesia. Data real-time dari turnamen, sharing session, dan member resmi.",
    image: "/og-distribution-map.jpg",
  },
};

type RoomLike = {
  title: string;
  status: "Open" | "Closed" | "Archived";
  matchTime: string;
  registrationDeadline: string;
  maxPlayers: number;
  /** Resolved by `getRoomByCode` (Convex storage URL or null). When
   *  set, the middleware prefers it over ROOM_OG_OVERRIDES and the
   *  global default. Admin uploads via the admin dashboard. */
  ogImageUrl?: string | null;
};

type BracketLike = { status: string } | null;

type OgState = {
  title: string;
  description: string;
};

/**
 * Decide the OG copy from room + bracket + count. Mirrors the user's
 * spec exactly:
 *   Open + no bracket           → '<title> · Pak Login Pak Team Splitter'
 *                                 'Open · N/M player · Form tutup HH.MM'
 *   Bracket Finished            → '<title> selesai'
 *                                 'Cek hasil match dan recap mabar.'
 *   Bracket exists (Active)     → 'Roster <title> sudah keluar'
 *                                 'Cek jadwal match, team kamu, dan daftar player.'
 *   Closed + no bracket         → '<title> · Form sudah ditutup'
 *                                 'Tunggu admin split team dan cek roster di link room.'
 *   Room not found / errors     → fallback global copy
 */
function deriveOg(
  room: RoomLike | null,
  bracket: BracketLike,
  validCount: number,
): OgState {
  if (!room) {
    return { title: FALLBACK_TITLE, description: FALLBACK_DESC };
  }
  if (bracket?.status === "Finished") {
    return {
      title: `${room.title} selesai`,
      description: "Cek hasil match dan recap mabar.",
    };
  }
  if (bracket && bracket.status !== "Finished") {
    return {
      title: `Roster ${room.title} sudah keluar`,
      description: "Cek jadwal match, team kamu, dan daftar player.",
    };
  }
  if (room.status !== "Open") {
    return {
      title: `${room.title} · Form sudah ditutup`,
      description:
        "Tunggu admin split team dan cek roster di link room.",
    };
  }
  return {
    title: `${room.title} · Pak Login Pak Team Splitter`,
    description: `Open · ${validCount}/${room.maxPlayers} player · Form tutup ${room.registrationDeadline}`,
  };
}

/**
 * HTML-escape a string for safe insertion into a meta `content="..."`
 * attribute. Targets the four characters that can break out of an
 * attribute value: ", &, <, >.
 */
function escAttr(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Replace the `content="..."` value of a meta tag matching a given
 * key/value pair (e.g. `property="og:title"`). Single-tag scope; the
 * regex is non-greedy and stops at the first `>`.
 */
function setMetaContent(
  html: string,
  attrPair: string,
  newContent: string,
): string {
  // Matches:  <meta {attrPair} ... content="OLD" ... />
  //   or     <meta ... content="OLD" ... {attrPair} ... />
  // Both orderings handled by two passes.
  const safe = escAttr(newContent);
  const a = new RegExp(
    `(<meta[^>]*${attrPair}[^>]*content=")[^"]*(")`,
    "i",
  );
  if (a.test(html)) return html.replace(a, `$1${safe}$2`);
  const b = new RegExp(
    `(<meta[^>]*content=")[^"]*("[^>]*${attrPair}[^>]*>)`,
    "i",
  );
  return html.replace(b, `$1${safe}$2`);
}

function setTitle(html: string, title: string): string {
  return html.replace(
    /<title>[^<]*<\/title>/i,
    `<title>${escAttr(title)}</title>`,
  );
}

/**
 * Inject `<meta property="og:url">` if absent — the shell doesn't
 * ship one today. Insertion site: just before the closing </head>.
 */
function ensureOgUrl(html: string, url: string): string {
  if (/property=["']og:url["']/i.test(html)) {
    return setMetaContent(html, `property="og:url"`, url);
  }
  return html.replace(
    /<\/head>/i,
    `<meta property="og:url" content="${escAttr(url)}"/></head>`,
  );
}

export default async function middleware(request: Request) {
  const url = new URL(request.url);

  // Static-page route handler runs FIRST so non-room paths (e.g.
  // /distribution-map) get their override without paying the cost
  // of a Convex round-trip. The matcher in `config` already
  // narrows requests; we just look up by exact pathname.
  const staticOg = STATIC_PAGE_OG[url.pathname.toLowerCase()];
  if (staticOg) {
    const shellRes = await fetch(new URL("/_shell.html", url.origin), {
      headers: { "user-agent": request.headers.get("user-agent") ?? "" },
    });
    if (!shellRes.ok) return; // serve fallback silently
    let html = await shellRes.text();
    const absoluteImg = staticOg.image.startsWith("http")
      ? staticOg.image
      : `${url.origin}${staticOg.image}`;
    html = setTitle(html, staticOg.title);
    html = setMetaContent(html, `name="description"`, staticOg.description);
    html = setMetaContent(html, `property="og:title"`, staticOg.title);
    html = setMetaContent(
      html,
      `property="og:description"`,
      staticOg.description,
    );
    html = setMetaContent(html, `property="og:image"`, absoluteImg);
    html = setMetaContent(html, `name="twitter:title"`, staticOg.title);
    html = setMetaContent(
      html,
      `name="twitter:description"`,
      staticOg.description,
    );
    html = setMetaContent(html, `name="twitter:image"`, absoluteImg);
    if (staticOg.imageWidth && staticOg.imageHeight) {
      html = setMetaContent(
        html,
        `property="og:image:width"`,
        String(staticOg.imageWidth),
      );
      html = setMetaContent(
        html,
        `property="og:image:height"`,
        String(staticOg.imageHeight),
      );
    }
    html = ensureOgUrl(html, `${url.origin}${url.pathname}`);
    return new Response(html, {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control":
          "public, max-age=0, s-maxage=300, stale-while-revalidate=900",
        "x-plp-og": "static-page",
      },
    });
  }

  // Strict path: /room/<code> or /room/<code>/<rest>
  const m = url.pathname.match(/^\/room\/([^/]+)(?:\/.*)?$/);
  if (!m) return; // not our concern; let SPA serve normally
  const roomCode = decodeURIComponent(m[1]);

  // 1) Fetch the SPA startup shell, not prerendered homepage markup.
  // We re-fetch it from the same origin so we always see the latest
  // build's HTML (no need to hard-code paths from this code).
  const shellRes = await fetch(new URL("/_shell.html", url.origin), {
    headers: { "user-agent": request.headers.get("user-agent") ?? "" },
  });
  if (!shellRes.ok) return; // serve fallback silently
  let html = await shellRes.text();

  // 2) Resolve room state. Wrapped in try/catch so a Convex hiccup
  //    never breaks page loads — we just return the unmodified
  //    shell on any failure.
  let og: OgState = { title: FALLBACK_TITLE, description: FALLBACK_DESC };
  // Diagnostic headers — non-sensitive, used to verify in production
  // whether the middleware actually resolved a per-room override or
  // fell back, and why. Visible in `curl -i`. Never include env values.
  let ogResolution: "room" | "fallback" = "fallback";
  let ogReason: string | null = null;
  // Hoisted out of the try block so the OG image resolution below
  // can prefer `room.ogImageUrl` (admin-uploaded via Convex storage)
  // over the hardcoded ROOM_OG_OVERRIDES fallback.
  let room: RoomLike | null = null;
  try {
    // Room metadata comes from the Supabase runtime (Convex is retired).
    const supabaseUrl = process.env.VITE_SUPABASE_URL?.replace(/\/$/, "");
    const publishableKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (!supabaseUrl || !publishableKey) {
      ogReason = "missing-env";
    } else {
      const convex = new PlpRuntimeClient(`${supabaseUrl}/functions/v1/plp-runtime`, publishableKey);
      const [roomRow, bracketBoard, validCount] = await Promise.all([
        convex.query(api.rooms.getRoomByCode, { roomCode }),
        convex
          .query(api.brackets.getBracketByRoom, { roomCode })
          .catch(() => null),
        convex
          .query(api.players.getValidPlayerCountByRoom, { roomCode })
          .catch(() => 0),
      ]);
      room = (roomRow as RoomLike | null) ?? null;
      if (!room) {
        ogReason = "room-not-found";
      } else {
        ogResolution = "room";
      }
      og = deriveOg(
        room,
        (bracketBoard as BracketLike) ?? null,
        Number(validCount) || 0,
      );
    }
  } catch {
    ogReason = "runtime-error";
  }

  // 2.5) Apply per-room OG override (if any). Resolution precedence:
  //      1. Admin upload (`room.ogImageUrl`, Convex storage URL,
  //         already absolute) — preferred when present.
  //      2. Hardcoded `ROOM_OG_OVERRIDES` map — kept as a fallback
  //         for legacy entries baked into the deploy.
  //      3. Global `ROOT_OG_IMAGE` (relative path → absolutized
  //         below).
  //      Title / description follow the same precedence: an admin
  //      upload doesn't override copy (the dynamic `deriveOg()`
  //      already mirrors `room.title` + status), so override map
  //      is the sole source for static title/description today.
  const override = ROOM_OG_OVERRIDES[roomCode.toLowerCase()];
  // og:image MUST be an absolute URL — WhatsApp / Discord crawlers
  // routinely fail to resolve relative paths, which is the silent
  // mode that makes a perfectly-correct relative `og:image` show
  // up as "no image" in the share preview. The static shell ships
  // with a relative `/og-image.png` for the homepage; we always
  // upgrade it to absolute here regardless of override status.
  const ogImagePath =
    room?.ogImageUrl ?? override?.image ?? ROOT_OG_IMAGE;
  const ogImage = ogImagePath.startsWith("http")
    ? ogImagePath
    : `${url.origin}${ogImagePath}`;
  const ogTitle = override?.title ?? og.title;
  const ogDesc = override?.description ?? og.description;

  // 3) Rewrite meta tags. Order: title first, then meta tags by
  //    selector. Each setMetaContent call is a no-op if the tag
  //    isn't present, so adding more tags later is safe.
  html = setTitle(html, ogTitle);
  html = setMetaContent(html, `name="description"`, ogDesc);
  html = setMetaContent(html, `property="og:title"`, ogTitle);
  html = setMetaContent(html, `property="og:description"`, ogDesc);
  html = setMetaContent(html, `property="og:image"`, ogImage);
  html = setMetaContent(html, `name="twitter:title"`, ogTitle);
  html = setMetaContent(html, `name="twitter:description"`, ogDesc);
  html = setMetaContent(html, `name="twitter:image"`, ogImage);
  // og:url is not in the static shell — inject it.
  html = ensureOgUrl(html, `${url.origin}${url.pathname}`);

  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      // Short Edge cache so a flurry of crawler hits doesn't slam
      // Convex. WhatsApp will cache the response for ~7 days
      // independently — that's the dominant constraint, not ours.
      "cache-control":
        "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
      // Diagnostic-only. Helps verify in production that the
      // middleware ran and which branch it took. Never includes
      // any secret value or env content.
      "x-plp-og": ogResolution,
      ...(ogReason ? { "x-plp-og-reason": ogReason } : {}),
    },
  });
}
