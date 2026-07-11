# Phase 4A Convex I/O and egress baseline

Recorded 2026-07-11 before the Phase 4A production deployment.

## Usage baseline

- Function calls: 3.3K / 1M
- Database storage: 13.6 MB / 512 MB
- Database I/O: 111.45 MB / 1 GB
- File storage: 75.92 MB / 1 GB
- Data egress: 514.24 MB / 1 GB
- Deployments: 3 / 40
- Top database I/O: `communityStats.getAdminDashboardStats` 46.77 MB; `memberDatabase.listMemberDatabaseRows` 26.13 MB; `profiles.listMemberVerificationProfiles` 15.34 MB.
- Billing-period dates, Action Compute, and per-function Function Calls/Data Egress breakdown were unavailable outside the Convex dashboard. Do not infer those values from error logs.

## Confirmed causes and changes

- Dashboard stats collected six full tables and analytics events reactively. Operational reads are now indexed/bounded; historical analytics totals use an explicit counter whose missing-backfill state is reported as incomplete.
- Member Database read up to 5,000 rows and returned `rawRow` in the reactive table feed. The table now uses Convex cursor pagination, server search/filtering, a 50-row initial limit, and loads `rawRow` only for the opened detail.
- Member Verification loaded every bucket together. It now loads one active bucket with a 25-row cursor page and separate authorized counts. The diagnostics-only legacy response remains isolated for backward-compatible deployment.
- Shared admin navigation duplicated notification subscriptions and loaded Landing Assets health on every route. A single shell subscription is shared, and Landing Assets health is skipped outside its route.
- Landing read both the distribution snapshot and full member distribution. The database fallback is skipped unless the snapshot explicitly resolves to missing.
- Public reviews are bounded to 12, tournament cards to 12, and dynamic Upcoming Event slides to 8. Upcoming Event records are excluded from the general landing asset payload.
- Landing/app analytics use a stable event ID with session-level pre-call dedupe and server idempotency.

## Data egress audit

- Production storage contained 26 public files totaling about 75.92 MB; the largest inspected PNG was about 6.47 MB.
- The hero and three active Upcoming Event PNGs are 1672×941. The hero is about 2.59 MB and each event banner about 2.37–2.65 MB.
- Previously every carousel image used eager loading, making roughly 7.5 MB of event banners eligible for initial download in addition to the hero. Phase 4A loads the first slide first and lazy-loads later slides when selected.
- Convex storage URLs are stable for a storage ID. The service worker intentionally does not public-cache cross-origin Convex storage responses; normal browser HTTP caching remains responsible for them, and private member data is not added to the public cache.
- New oversized PNG/JPEG admin uploads are resized to at most 1920×1080 and encoded as WebP at quality 0.82 when that produces a smaller file. Existing production originals are not deleted or rewritten.

## Performance budgets

- Member Database initial and subsequent page: at most 50 rows; no `rawRow` in list projection.
- Member Verification active tab: at most 25 rows initially and 50 rows per backend request; raw Clerk IDs forbidden.
- Public reviews: at most 12.
- Public tournament cards: at most 12, so bracket lookups are also bounded to 12.
- Active Upcoming Event slides: at most 8 and remain dynamic.
- Landing member distribution: no member-database scan when an active snapshot exists.
- Landing/app analytics: one intended event ID per path/session; duplicate mutation is idempotent.
- Landing Assets health: skipped outside `/admin/landing-assets`.
- Historical analytics totals are never shown as authoritative before the explicit counter reconciliation.

## Operations

Run `analytics:backfillCounters` as an authenticated admin dry run before its non-dry run. The operation is explicit, performs no event deletion or rewrite, and is never called by page render. Record post-deploy usage deltas at approximately 1, 6, and 24 hours before resuming Phase 4B.
