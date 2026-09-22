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
// SPA setup notes (see git history for context).
//
// PWA service worker is hand-authored at /public/sw.js — registered
// from src/routes/__root.tsx on app boot. Vite-plugin-pwa was tried
// but doesn't co-operate with TanStack Start's prerender step.

export default defineConfig({
  cloudflare: false,
  vite: {
    build: {
      modulePreload: {
        resolveDependencies: () => [],
      },
    },
  },
  tanstackStart: {
    router: {
      routeFileIgnorePattern: " 2\\.tsx$",
    },
    pages: [
      {
        path: "/",
        prerender: {
          outputPath: "/index.html",
          crawlLinks: false,
        },
      },
    ],
    spa: {
      enabled: true,
      maskPath: "/spa-shell",
    },
  },
});
