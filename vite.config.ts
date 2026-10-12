// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, cloudflare (build-only),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... } }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createOfflineRouteSmokeViteConfig,
  getOfflineRouteSmokeLovableOptions,
} from "./scripts/route-smoke-build-lib.mjs";

// Vite may preload .env.local before evaluating this config. Only the wrapper
// mode marker is needed here; the smoke builder already validates its clean env.
const routeSmokeEnvironment = { PLP_ROUTE_SMOKE_MODE: process.env.PLP_ROUTE_SMOKE_MODE };
const projectRoot = dirname(fileURLToPath(import.meta.url));
const offlineRouteSmokeConfig = createOfflineRouteSmokeViteConfig(
  routeSmokeEnvironment,
  projectRoot,
);
const offlineRouteSmokeLovableOptions = getOfflineRouteSmokeLovableOptions(routeSmokeEnvironment);

// ---------------------------------------------------------------------------
// Deployment target: Vercel (static SPA)
// ---------------------------------------------------------------------------
// SPA setup notes (see git history for context).
//
// PWA service worker is hand-authored at /public/sw.js — registered
// from src/routes/__root.tsx on app boot. Vite-plugin-pwa was tried
// but doesn't co-operate with TanStack Start's prerender step.

export default defineConfig({
  ...offlineRouteSmokeLovableOptions,
  cloudflare: false,
  vite: {
    ...(offlineRouteSmokeConfig ?? {}),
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
