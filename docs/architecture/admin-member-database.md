# Database Member ownership

`/admin/database-member` owns the URL, token/focus boundary and shared AdminShell
composition. `DatabaseMemberPanel` owns persistent import state and the selected
tab/import filter. `MemberDatabaseBoundary` contains each failing workflow locally.
Navigation and route access use `member_database`.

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
