# Analytics context packet

## Status and ownership

Repository status: `ACTIVE_WORKING`; production status: `UNKNOWN` without authenticated
production verification. `/admin/analytics` is canonical. `/admin/distribution` is a
reachable compatibility alias that composes the same feature. Both route files are thin
shells; `AnalyticsAdminPage` owns login/shell composition and `CommunityAnalytics` owns
the reactive snapshot workflow. Largest feature module: 343 lines. No frontend split is
needed by the current size contract.

## Dependency map

`/admin/analytics` or `/admin/distribution` → token/focus refresh and `AdminLoginGate` →
`AdminShell` route capability → `CommunityAnalytics` local snapshot-name, generation,
publishing, and slow-load state → `distributionSnapshots.listAdmin` and
`distributionSnapshots.getLiveCensus` → `requireAdminCapability(..., "analytics")` →
`convex/distributionSnapshots.ts` → `getCanonicalCommunityCensus` in
`convex/communityCensus.ts` → `signedUsers`, `profiles`, `memberDatabaseRows`, and
`distributionSnapshots`.

Generate, publish, and archive UI actions call `distributionSnapshots.generate`,
`distributionSnapshots.publishGenerated`, and `distributionSnapshots.archive` through
`src/lib/distribution-snapshots.ts`. `repairActiveSnapshotMembers` also requires
`analytics`, but no caller is present in the current frontend graph; retain it as
`UNKNOWN` operational compatibility until its callers are proven.

## Data and lifecycle contract

- `communityCensus.ts` derives its census from all `signedUsers`, all `profiles`, and at
  most 5,000 `memberDatabaseRows`. These reads use `collect()` / `take(5_000)` without an
  index. The current scale expectation is a bounded imported-row fallback and full
  account/profile aggregates; no index change is proposed from this audit.
- `distributionSnapshots.by_status` supports active and draft lookup. Admin history and
  public history read the snapshot table and sort in memory; expected work therefore
  grows with retained snapshot history. The current UI displays this history.
- Generate creates an idempotent draft for the same title and census fingerprint.
  Publish archives the existing active rows and activates the selected draft only if
  its source fingerprint still matches the current census. Archive changes the selected
  row to `archived`.
- The publish handler has a comment saying it does not require the draft to equal live,
  while the immediately following fingerprint check rejects stale drafts. The executable
  behavior and `distributionSnapshotLifecycle.test.ts` are authoritative: stale drafts
  are rejected. Correct the misleading comment in a separate code-only maintenance diff.
- Legacy snapshot fields remain optional. Public projections strip member-level and
  nested identity/contact fields from snapshot JSON. Public city drilldown returns safe
  display names; admin projections retain the operational snapshot diagnostics.

## Public and member consumers

- `PublicLanding` reads `distributionSnapshots.getActive` and projects the public map via
  `memberDirectory`; landing stats and community stats read the active snapshot through
  the `by_status` index.
- `/distribution-map` reads the current live distribution and public non-draft history
  with `distributionSnapshots.listAll`. `RegionDrawer` calls
  `distributionSnapshots.getCityMembers` for a city drilldown.
- `distributionSnapshots.getActive`, `listAll`, and `getCityMembers` are public APIs.
  Preserve their API names, safe output projections, and public/member behavior when
  changing admin internals.

## Tests and production evidence

Relevant coverage includes `convex/communityCensus.test.ts`,
`convex/distributionSnapshotLifecycle.test.ts`,
`convex/distributionSnapshotsPrivacy.test.ts`, `convex/adminAccessResolution.test.ts`,
`convex/dataStrip.test.ts`, `src/lib/distribution-snapshot-lifecycle-ui.test.ts`,
`src/lib/distribution-map-drilldown-recovery.test.ts`,
`src/lib/distribution-snapshots.test.ts`, and public landing/map tests.

Local test coverage does not establish production operation. No authenticated production
Analytics workflow was performed during this audit; status remains `UNKNOWN`.
