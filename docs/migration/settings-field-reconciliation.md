# Settings source reconciliation

The full read-only export of production deployment `mellow-ermine-742` was created at
`2026-11-26T04:33:59.772Z` (archive SHA-256
`81c0794e7ffc89f56a73440cf8cbfdcecf59a929d14d70fbf715e4d5062ce43c`). It compared
71 collections and 63,571 documents with the DEV snapshot copied on 2026-11-18:
0 inserts, 0 updates, 0 deletes, and 63,571 unchanged. All 137 storage metadata
records also matched by ID, byte count, MIME type, and SHA-256.

That export is a consistent point-in-time comparison, not proof that production had
no writes after its timestamp. A write freeze is not attested, and the baseline import
record has no export timestamp. `source_deltas_synced` therefore stays blocked in
DEV and PROD until a fresh cutoff is established and compared. Production import
remains blocked.

## `mabarSettings` field policy

- `_id` and `source_run_id` must match between the DEV runtime row and source
  snapshot.
- The only permitted payload differences are numeric `updatedAt` and
  `portalUpdatedAt` values. Import preserves every runtime field and keeps the
  greater timestamp for each field present on either side.
- Reject a differing ID, source run, or any other payload field.
- When no runtime row exists, the source payload and source run are inserted
  unchanged.

The observed DEV runtime timestamps are newer than the snapshot timestamps. This
policy keeps those writes and never replaces them with the older snapshot. The
source-import migration takes table locks while it checks conflicts and applies
the merge so a concurrent admin write cannot slip between those steps.

The source `communityInviteSettings.mode` is `controlled_test`. Settings contract
fixtures use only `disabled`, reject `production_enabled`, and never call campaign
prepare, queue, delivery, or dispatcher operations. No external invitation was
sent during verification; the source setting is not represented as `disabled`.
