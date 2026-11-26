import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext } from "@tanstack/react-router";
import { RootApp } from "@/components/root/RootApp";
import { RootShell } from "@/components/root/RootShell";
import { ErrorComponent, NotFoundComponent } from "@/components/root/RootRouteFallbacks";
import { getRootResourceHints, getRouteSmokeModeMeta } from "@/lib/root-resource-hints";
import appCss from "../styles.css?url";

const routeSmokeMode = import.meta.env.VITE_ROUTE_SMOKE_MODE as string | undefined;
const rootResourceHints = getRootResourceHints({
  routeSmokeMode,
  // No preconnect to the retired Convex host once the Supabase runtime serves the app.
  convexUrl:
    import.meta.env.VITE_PLP_CONVEX_RUNTIME === "enabled"
      ? undefined
      : (import.meta.env.VITE_CONVEX_URL as string | undefined),
  clerkPublishableKey: import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined,
});

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      // Theme color matches the splash background — iOS uses this
      // for the status bar area when standalone (PWA installed).
      { name: "theme-color", content: "#F7F3EA" },
      // iOS PWA flags — make installed app feel native.
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { name: "apple-mobile-web-app-title", content: "Pak Login Pak" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "plp-ui-baseline", content: "plp-public-v3-6cc" },
      { title: "Pak Login Pak — Mabar Rapi, Turnamen Jalan" },
      {
        name: "description",
        content:
          "Komunitas MLBB bapak-bapak untuk mabar, turnamen, team split, distribution map, history, dan announcement.",
      },
      { property: "og:title", content: "Pak Login Pak — Mabar Rapi, Turnamen Jalan" },
      {
        property: "og:description",
        content:
          "Komunitas MLBB bapak-bapak untuk mabar, turnamen, team split, distribution map, history, dan announcement.",
      },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "https://pakloginpak.web.id/images/og-pakloginpak.png?v=2" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "Pak Login Pak — Mabar Rapi, Turnamen Jalan" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Pak Login Pak — Mabar Rapi, Turnamen Jalan" },
      ...getRouteSmokeModeMeta(routeSmokeMode),
      {
        name: "twitter:description",
        content:
          "Komunitas MLBB bapak-bapak untuk mabar, turnamen, team split, distribution map, history, dan announcement.",
      },
      {
        name: "twitter:image",
        content: "https://pakloginpak.web.id/images/og-pakloginpak.png?v=2",
      },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "shortcut icon", href: "/favicon.ico?v=5" },
      { rel: "icon", type: "image/png", href: "/favicon.png?v=5" },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg?v=5" },
      { rel: "icon", type: "image/png", sizes: "16x16", href: "/favicon-16x16-v3.png?v=5" },
      { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32x32-v3.png?v=5" },
      { rel: "icon", type: "image/png", sizes: "192x192", href: "/icons/plp-icon-192-v3.png?v=5" },
      { rel: "icon", type: "image/png", sizes: "512x512", href: "/icons/plp-icon-512-v3.png?v=5" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon-v3.png?v=5" },
      { rel: "manifest", href: "/manifest.webmanifest?v=6" },
      ...rootResourceHints,
    ],
  }),
  shellComponent: RootShell,
  component: RootRouteComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootRouteComponent() {
  const { queryClient } = Route.useRouteContext();
  return <RootApp queryClient={queryClient} />;
}
