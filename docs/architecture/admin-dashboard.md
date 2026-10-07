# Admin Dashboard context

## Dependency map

| Owner                                                          | Responsibility                                                                                                                            |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `/admin` → `src/routes/admin.tsx`                              | Route metadata, admin session/login gate, `AdminShell` capability boundary, feature composition                                           |
| `src/features/admin/dashboard/DashboardPage.tsx`               | Tournament summary query, retry/error boundary, tournament navigation cards                                                               |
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

## Capability finding retained for a separate behavior change

`AdminDashboardWidgets` always renders `HermesOpsCard`. That card starts its query when
it has an admin token, while the backend requires `hermes_ops`. Dashboard admits
`dashboard`; Legacy Room Tools admits `tournament_management`, while the shared panel's
two community stats queries require `dashboard`. The overview is enclosed by one error
boundary on Dashboard. These source-proven grants can reject nested queries and hide
the surrounding summary cards. Destination links also render without filtering by the
destination capability. Production manifestation has not been verified.

The matrix classifies Dashboard as `ACTIVE_PARTIAL` until those query owners are
admitted consistently. Keep the fix in a separate capability behavior checkpoint with
mounted admission tests; this architecture extraction preserves current query calls,
guards and presentation.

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
