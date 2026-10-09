# Application shell ownership

`src/routes/__root.tsx` owns the root URL registration, document metadata, stylesheet and
shell wiring. Keep it below 250 lines. Its route component reads the TanStack root context
and passes the existing QueryClient into `RootApp`.

| Owner | Responsibility | Main dependencies |
| --- | --- | --- |
| `src/components/root/RootShell.tsx` | HTML document, Clerk provider, Clerk boot error boundary and recovery screen | Clerk localization, admin-safe diagnostics |
| `src/components/root/RootApp.tsx` | hydration and boot state, service worker, standalone launch redirect, provider selection, route branch composition | `auth-view`, `root-hydration-state`, `pwa-launch`, Clerk and Convex providers |
| `src/components/root/AuthFlowComponents.tsx` | sign-in/up, existing-session redirect, pending Clerk tasks, push subscription lifecycle | Clerk, password recovery, `auth-session-lifecycle` |
| `src/components/root/SignedInWithProfileGate.tsx` | authenticated profile read, onboarding and pending-review redirects, member shell admission | profiles query, `member-experience`, `pending-review-access`, `member-status`, `member-shell` |
| `src/components/root/MemberAccessScreens.tsx` | local navigation retry and member verification states | `member-status` |
| `src/components/root/RootRouteFallbacks.tsx` | root 404 and route error UI | TanStack Router, admin-safe diagnostics |

Behavior contracts remain owned by pure state and route tests: root hydration, auth view and
redirect policy, Clerk session lifecycle, member experience, pending-review access, and PWA
launch. Source-level tests use `src/lib/__tests__/root-source.ts` to inspect the route and
its composed owners together. The architecture contract enforces route and module bounds.

The split preserves route paths, metadata, provider choice, Clerk tasks and redirects,
service-worker startup, profile query gates, push subscription lifecycle, error boundary
count and member verification behavior.

Edge metadata middleware for application routes must enrich `_shell.html`, not the
prerendered homepage `index.html`. Preserve the SPA startup body while changing head
metadata. Local static route smoke does not execute Vercel middleware; deployed route
smoke is required to verify that boundary.

Public visual capture waits for populated hero statistics and loaded canonical team
logos as well as fonts and visible images. Static landing markup can appear before
those inputs are ready; golden images and tolerance must not change to admit loading UI.

## Decomposition checkpoint — 2026-10-09

The root route moved from 1,007 lines to 79. Its largest owner is `RootApp.tsx` at 289
lines; all six extracted owners are below 300. Validation passes: full suite **352 files /
4,020 tests**, typecheck and generated Convex contracts, production build, 29 stable routes,
public artifact (184 files), unchanged public visuals (desktop 0.045%, mobile 0.000%),
Profile responsive fixture, and Hermes build/visual isolation. Route smoke is runtime-clean
for all covered routes except the four auth callback/app-launch variants where the deployed
Clerk key rejects localhost origins with HTTP 400. No route, schema, API, or lifecycle rule
changed.
