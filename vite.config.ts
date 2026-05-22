// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, cloudflare (build-only),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... } }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

// ---------------------------------------------------------------------------
// Deployment target: Vercel (static SPA)
// ---------------------------------------------------------------------------
// Originally this project was wired for Cloudflare Workers via the Lovable
// preset's built-in `cloudflare` plugin and a custom SSR error wrapper at
// src/server.ts. To deploy on Vercel without a custom serverless adapter, we:
//
//   1. Disable the Cloudflare plugin (cloudflare: false).
//   2. Enable TanStack Start's SPA mode, which prerenders an index.html
//      shell and lets the React Router take over client-side. Vercel can
//      then serve `dist/client/` as ordinary static assets.
//
// The Cloudflare-specific custom server entry at `src/server.ts` is no
// longer used in this build mode (it is harmless to keep on disk, but the
// `tanstackStart.server.entry` redirect is removed because there is no
// SSR worker to wrap).
//
// Notes:
//   - SSR features (server functions, SSR error middleware in src/start.ts)
//     are not active in SPA mode. None of the current routes use them.
//   - Vercel's "Vite" framework preset auto-detects this output. We still
//     ship a vercel.json to set the output directory and the SPA fallback.
export default defineConfig({
  cloudflare: false,
  tanstackStart: {
    spa: {
      enabled: true,
      // Emit the prerendered shell as `dist/client/index.html` (default is
      // `/_shell.html`). Vercel's static hosting expects index.html at the
      // output root.
      prerender: { outputPath: "/index" },
    },
  },
});
