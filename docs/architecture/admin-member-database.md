# Database Member ownership

`/admin/database-member` owns the URL, token/focus boundary and shared AdminShell
composition. `DatabaseMemberPanel` owns persistent import state and the selected
tab/import filter. `MemberDatabaseBoundary` contains each failing workflow locally.
Navigation, route access and all 22 private backend endpoints use `member_database`.
The three member identity/link endpoints keep their authenticated ownership policy.

## Workflow boundaries

| Owner | Responsibility | Canonical data |
| --- | --- | --- |
| DatabaseMemberPanel + ImportControls | Parse first sheet → map → validate/preview → sequential 200-row chunks → finalize | memberImports, memberDatabaseRows |
| MemberDatabaseTable | Debounced indexed filters, 50-row pagination, export and drawer composition | memberDatabaseRows, memberImports |
| MemberDrawers | Reactive detail; edit form initialized from the selected row snapshot | memberDatabaseRows |
| ImportHistoryTab | Import details, export and return to Data with an import filter | memberImports, memberDatabaseRows |
| DuplicateResolverTab | Existing client grouping/order, keyed canonical choice and sequential resolution | memberDatabaseRows |
| MemberClaimsSection | Pending review and existing claimed-row presentation | memberClaims, memberDatabaseRows, profiles |
| AuditLogTab | Latest persisted audit and import fallback events | memberDatabaseAuditLogs, memberImports |
| MemberDatabasePresentation | Statistics, badges and row primitives shared within this domain | existing canonical statistics query |
| model/types | File/CSV browser adapters and existing DTO contracts | no separate persisted state |

## State and compatibility

Importer state stays in the persistent panel, so switching tabs preserves parsed
file, mapping and preview. Each tab mounts conditionally and keeps its own existing
state/subscription lifetime. Drawer forms initialize once per mount. Duplicate
cards retain their `groupId` key and selection across reactive row updates.

Keep `member-import`, `member-admin` and `admin-member-select` at their library
paths: they have independent import/matching/export consumers. CSV keeps BOM and
formula escaping. Import writes remain valid-only and sequential; finalize counts,
confirmation, busy scopes, labels and session containment are compatibility rules.

## Import lifecycle

An import transitions from `preview` to either `imported` or `failed`. Only a
`preview` import accepts row chunks or finalization. If a client reports a chunk
failure after creating the import, it records the bounded error on the import history
row. Partial rows remain persisted and visible for inspection; the failure path does
not delete data automatically. If the finalize response is lost after the backend
committed, reconciliation reads the terminal state and leaves `imported` unchanged.

Convex entrypoints remain `memberDatabase.*`, `memberDatabaseAdmin.*` and
`memberLink.*`. Member identity/link endpoints consumed by Profile and Complete
Profile use their authenticated member policy. Public directory/distribution/census
and backup projections retain their own contracts. Admin raw rows/contact data
must not enter public member projections.

## Executable checks

`admin-architecture.test.ts` bounds every owner and the route. The mounted
`DatabaseMemberPanel.state.test.tsx` checks tab-switch preservation. The three
route/UI/admin-flow source readers use an explicit canonical owner list in
`admin-database-member.test-support.ts`, retaining API, privacy, error-boundary,
SoftSelect and query-argument assertions. Existing import/export/duplicate/identity,
pagination and public projection tests remain authoritative.

## Permission contract

`memberDatabaseAccess.integration.test.ts` enumerates 10 import/table, 8 edit/export/
audit and 4 private claim endpoints. An active admin without member_database is
denied before reads or writes. Missing/expired/pending/disabled sessions are denied;
granted admins and superadmins retain import → persistence → claim approval/rejection
→ profile/link readback and original actor labels. Member IDs resolve from server
authentication; client-supplied identity does not replace it. Upload URL generation
in convex-test is an authorization check, not storage-byte or production upload proof.
`memberDatabaseAdmin.listDuplicateMemberGroups` has no app caller and the UI uses client
grouping from the export feed; retain the API as UNKNOWN because external callers cannot
be ruled out.

## Scale and deletion limits — 2026-10-09

The CSV/export feed caps its scan at 5,000 and returns `capped`, but the mounted export
and Duplicate Resolver ignore that flag. At the ceiling, the download can be presented
as complete even though it is partial. Import history and pending-claim lists each return
at most 100 rows, while the claimed-member view requests at most 1,000; these views do
not indicate truncation. Production cardinality is unknown, so these are confirmed
contract gaps with unproven production impact.

`deleteMemberImport` currently deletes the import rows and import record without
resolving linked `memberClaims` or optional storage files. A pending claim can remain
without its row and fail later approval. No tracked UI caller was found. Preserve the
public API while deletion/claim retention semantics are decided; do not infer cleanup
policy from the current implementation.
