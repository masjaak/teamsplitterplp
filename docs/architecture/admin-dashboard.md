# Admin Dashboard context

## Dependency map

| Owner                                                          | Responsibility                                                                                                                            |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `/admin` → `src/routes/admin.tsx`                              | Route metadata, admin session/login gate, `AdminShell` capability boundary, feature composition                                           |
| `src/features/admin/dashboard/DashboardPage.tsx`               | V01.1 Overview: "Perlu perhatian" queue (review row on `dashboard` + `review_approval`, Hermes row on `hermes_ops`, tournament draft row), flat tournament figures, retry/error boundary, navigation links. No mutations |
| `src/features/admin/shared/overview/AdminDashboardWidgets.tsx` | Shared operational summary used by Dashboard and Legacy Room Tools; hydrates the existing admin token and subscribes to aggregate queries |
| `src/features/admin/shared/overview/DashboardPrimitives.tsx`   | Chart, metric, pill and mini-stat presentation components                                                                                 |
| `src/components/admin/HermesOpsCard.tsx`                       | Hermes runtime summary card embedded by the shared operational summary                                                                    |

The operational summary belongs in `admin/shared` because Dashboard and the
independent Legacy Room Tools domain both render it. It contains no tournament-domain
implementation. Its links remain destination navigation; each destination route owns
its own access gate.

## Query and data ownership

| Frontend query                            | Backend guard | Data source                                                                                                                                |
| ----------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `tournaments.dashboardSummary`            | `dashboard`   | `rooms`, `tournaments`, `tournamentParticipants`; currently collects each table before calculating counts                                  |
| `communityStats.getAdminDashboardStats`   | `dashboard`   | `signedUsers`, `rooms`, `brackets`, `publicReviews`, `landingImageAssets`, `tournamentResponses`, `pushSubscriptions`, `pushAnnouncements` |
| `communityStats.getAdminAnalyticsStats`   | `dashboard`   | `analyticsEvents`, `analyticsCounters`                                                                                                     |
| `hermesOps.getOps` inside `HermesOpsCard` | `hermes_ops`  | Hermes operational tables                                                                                                                  |

The dashboard has no mutations and no public/member data consumer. Existing aggregate
read limits and count semantics are covered by the Phase 4A query tests. The three
dashboard-owned queries are guarded by the route's `dashboard` capability.

## Capability behavior

`AdminDashboardWidgets` hydrates the active access snapshot before issuing dashboard
queries. It returns no overview for an admin without `dashboard`; it mounts
`HermesOpsCard` only when `hermes_ops` is also granted. Legacy Room Tools embeds the
same capability-aware overview, so a Tournament Management-only admin does not issue
the dashboard or Hermes queries. Backend guards remain authoritative. Destination links
are not filtered by destination capability; each destination route still enforces its
own gate.

Mounted admission tests cover these conditions. Repository status is `ACTIVE_WORKING`;
production status remains `UNKNOWN` until authenticated production smoke.

## Architecture and regression gates

The route is a thin shell; page/query ownership lives in the dashboard feature. The
shared overview and its chart/presentation helpers stay below 500 lines. The route,
feature page and shared overview structure are checked by
`src/lib/admin-architecture.test.ts`; import boundaries and runtime cycles are covered
by `scripts/architecture-contract.test.ts`.

Focused source contracts cover dashboard labels and error isolation, Hermes-card
composition, competition navigation and query capability. `convex/adminAccessResolution`
checks the dashboard grants; `phase4a.ioOptimization` checks bounded aggregate reads.
Those source contracts do not substitute for authenticated production smoke.

## First-open load (2026-12-08)

The Neon runtime client refetches every mounted query every 30 s while the tab is visible,
so the overview mounts only `tournaments.dashboardSummary` and the review count. The review
row reads `publicReviews.pendingCount`, the same query and args as the shell badge (one shared
subscription, `review_approval` gated). `AdminDashboardWidgets` (operational stats, analytics,
Hermes card) mounts after "Tampilkan ringkasan operasional". Measured on production Neon data
(read-only SQL equivalents of each query): 1,879 rows / 1,121,393 B → 285 rows / 161,356 B per
load and per refresh. `dashboardSummary` still collects rooms/tournaments/participants; reducing
it further needs a count/aggregate the Convex query API does not expose.
