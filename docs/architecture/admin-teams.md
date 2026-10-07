# Team Management contracts

## Dependency packet

Both `/admin/team-management` and `/admin/teams` retain their route metadata and
compose `TeamManagementAdminPage`, which owns the shared token/focus/login boundary
and canonical shell. The page composes one TeamManagement feature from
`features/admin/teams/TeamManagementSection`; neither route imports another route.
Navigation/resolver capability is team_management.

Feature → public reactive teams.getTeamCatalogSettings → persistent teamCatalog
rows and legacy teamCatalogSettings.disabledCodes. This display query does not
synthesize catalog rows when the persistent catalog is empty. Curated BRANDED_TEAMS
identity/logo fallback belongs to loadActiveTeamCatalog for registration/generation.
Toggle → lib/teams.setTeamDisabled → adminMutation token wrapper → teams.setTeamDisabled
→ persisted active flag/disabled codes → reactive settings readback. The bounded
teams.ts backend also exposes syncTeamCatalog, an operational compatibility API.
The active setTeamDisabled mutation enforces team_management before reads/writes.
The uncalled syncTeamCatalog operation retains its generic guard pending permission
ownership evidence; registration/generation helpers retain their public trust boundary.

Public room registration and legacy room tools consume catalog settings. Players,
competitive selection and tournaments reuse loadActiveTeamCatalog. Generated room/
tournament identity snapshots remain stable when catalog availability changes.
Do not rewrite generated identities or infer logos from team-name strings.

## State and presentation lifetime

The query is canonical display state; mutation acknowledgment does not replace its
rows optimistically. Pending command busy state remains scoped to the selected code
through the existing single busy value. Success/error feedback and finally clearing
retain their original ordering. A rejected command retains query rows.

Undefined settings starts a three-second slow timer. Settings readback clears slow
state; dependency cleanup cancels the timer, including on unmount. Metadata, URLs,
breadcrumb, table markup, team logos, counts, copy and classes remain unchanged.
No new hook/store/shared feature/API/schema is introduced.

## Harness

Mounted acceptance cases pass before/after movement: loading timer/readback/cleanup,
pending command and non-optimistic rows, failure/reset. Existing team catalog bootstrap,
conflict/idempotence/active-state/fallback and public identity tests remain authoritative.
Architecture checks bound routes/owner and prevent route/unrelated-feature imports.
Both URL aliases belong in the route-smoke catalog. Runtime capability admission is
a separate policy test; anonymous route smoke is not authenticated mutation proof.

Toggle admission: missing/expired/pending/disabled sessions and an active admin
without team_management are rejected without either catalog source changing.
Granted admin/superadmin retain normalization, settings/catalog readback and identity.
The capability guard precedes even blank-code handling. Public settings and plain
catalog helpers remain public/shared; no duplicate guard is added downstream.
