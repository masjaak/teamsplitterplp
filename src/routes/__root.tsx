import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext } from "@tanstack/react-router";
import { RootApp } from "@/components/root/RootApp";
import { RootShell } from "@/components/root/RootShell";
import { ErrorComponent, NotFoundComponent } from "@/components/root/RootRouteFallbacks";
import appCss from "../styles.css?url";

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
      // Resource hints — open TCP / TLS to third-party origins early
      // so first request from React+Clerk doesn't pay full handshake.
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "preconnect", href: "https://clerk.pakloginpak.web.id" },
      { rel: "dns-prefetch", href: "https://mellow-ermine-742.convex.cloud" },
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
