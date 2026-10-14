# Tournament V2 — Open Issues and Risks

**Updated:** 2026-10-14

## Phase A blockers

| ID | Status | Issue / impact | Next evidence/action |
|---|---|---|---|
| B-01 | PARTIAL | Bounded production inventory is complete and in `14-PRODUCTION-COMPATIBILITY-MANIFEST.md`; exact owner mapping for the named 1vs1 and Friendly Match records remains unresolved. Season 1 has no live bracket/history record. | Preserve all mapped sources. Ask the competition owner to map the 17 Agustus individual events and any external Friendly Match label before migration. |
| B-02 | DEFERRED BY USER | Staging frontend/Vercel binding remains unverified. The user directed this session to focus on implementation and defer the broken staging stage. | No staging deploy or smoke test. Resume only when the staging path is reopened; do not substitute production. |
| B-03 | RELEASE ONLY | Latest live production deployment SHA is unknown. Local canonical HEAD matches the supplied baseline, not independently verified Vercel provenance. | This does not block isolated local development. Verify before any future release; production deployment is not authorized. |
| B-04 | NON-BLOCKING / FALLBACK USED | Codebase Memory lists three projects, but not this feature worktree. No reindex was run; focused filesystem and document inspection supplied the required evidence. Local Vercel CLI/environment access remains unavailable. | No reindex or repeated MCP retry. Preserve Vercel release gates for a future release. |
| B-05 | PASS — OFFLINE ROUTE SMOKE | The two-stage Seatbelt runner builds the actual app with local Clerk/Convex fixtures, then serves it on an exact loopback port with CDP HTTP interception. External TCP/UDP probes, controlled browser HTTP, and browser WebSocket attempts are denied. All 49 critical routes hydrate with 0 runtime errors and 0 unexpected external browser attempts; auth callback and Room alias navigation pass. | Keep this as `ROUTE_SMOKE_ISOLATED`; do not treat it as persistent backend E2E. Rerun after any root/auth/routing/harness change. |
| B-06 | PASS — DEV CONTRACT SYNC / BOOTSTRAP REMOVED | Dedicated `reza-pahlevi:teamsplitterplp:dev/tournament-v2` (`formal-peccary-255.convex.cloud`, Development) was synchronized after the archived-state admin projection change, then synchronized again after removing the temporary admin bootstrap function. Remote function-spec confirms the bootstrap function is absent; `PLP_V2_E2E_BOOTSTRAP_TARGET` is absent. The bounded `PLP_V2_E2E_FIXTURE_TARGET` remains. | Keep staging/prod out of this task. Recheck compatibility before any future frontend deployment. |
| B-07 | PASS — FINAL BACKEND BROWSER E2E | The authenticated run against the exact dev deployment passed after the archive projection and type-only bracket-row changes. It exercised persistent registration/quota/waitlist, 160-player/32-team generation and lock, RR/SE/DE/GFR, schedules, member views/realtime, and capability denials. All actors and fixtures were deleted and independently read back absent. | Keep the result scoped to the recorded development scenarios. Do not infer staging readiness or release-candidate status. |
| B-08 | PARTIAL — TESTING TOKEN EXPIRY | Actual Clerk development email-code sign-in UI, identity/Convex subject, session persistence, sign-out and protected profile route passed. Actual custom PLP admin username/password UI, capability boundaries, operator revocation and protected operations passed. Both disposable Clerk users returned not-found after deletion and temporary admin/access/session records are absent. The Testing Token is removed locally, but Clerk's API inventory exposed no revoke operation and its exact expiry was not retained; server-side expiry is NOT VERIFIED. | No persistent Clerk identity remains. Confirm the short-lived Testing Token has expired through its documented lifetime before any future reuse; do not store it outside ignored mode-0600 config. Clerk-admin identity binding remains a separate reviewed security change. |

## Development E2E identity and bootstrap record — 2026-10-13

- Existing admin storage is `admins` (custom username and PBKDF2-SHA256 password hash), `adminAccess` (required `clerkUserId`, role/status/capabilities), `adminSessions` (opaque custom-login sessions), and `adminAuditLogs`.
- `createAdminInvite` requires an active superadmin. `registerAdminWithInvite` creates an active admin but stores `clerkUserId: ""`. `requireAdmin` checks the admin session, its linked `adminId`, active `adminAccess`, and capabilities; it does not compare the current Clerk subject with `adminAccess.clerkUserId`. Therefore, a stored Clerk ID is currently metadata, not an enforced binding between Clerk identity and the custom admin session.
- Two Clerk `clerk_test` member identities were used. PLP admin identities were not Clerk identities: the actual system uses custom username/password sessions. One temporary Superadmin and one bracket-only operator were seeded with fixed server-side roles; the Superadmin bootstrap was a temporary internal operation with an exact dev-target guard and audit record. The bootstrap module and flag were removed after use. No anonymous public bootstrap endpoint remains.
- The temporary Superadmin bootstrap used an internal mutation with fixed server-side roles, exact dev-target and empty-state guards, and an audit record. The temporary source module and environment marker were removed after seeding; no anonymous public bootstrap endpoint remains.
- The 2026-10-13 checkpoint created five namespaced dev events. The final 2026-10-14 run superseded it with seven namespaced events and 306 bounded test player rows; real Convex mutations and independent reads verified persistence. Its private ledger reported `cleanupVerified=true` with no error. A final reconciliation removed the one older empty ledgered room/tournament and verified zero E2E namespace rooms, tournaments, players, or profiles. All six unique ledgered Clerk IDs are not-found; all private ledgers and runner temp directories were removed. Admin/access/session/PIN-attempt rows are zero; four sanitized bootstrap audit records remain.
- Egress was verified against only `renewing-colt-76.clerk.accounts.dev`, `formal-peccary-255.convex.cloud`, and `formal-peccary-255.convex.site` on TLS 443. Unknown destinations were denied; controlled external TCP/UDP and WebSocket probes were blocked. `img.clerk.com` received only an image-level local placeholder and was not allowed network access.
- Both Clerk member test identities were deleted through the Clerk Backend API using the explicit development secret key for the exact instance; follow-up reads for both returned `resource_not_found`. The ignored `.env.e2e.local` was cleared and remains mode 0600. No production member data was used. The custom admin model does not bind a Clerk user to the admin session; that trust contract remains unchanged and requires a separate reviewed security change.

## Product/architecture questions still OPEN

- Does a room support multiple active tournament records? Existing schema allows multiple.
- Exact rank-score weights, unknown-rank mapping, fairness thresholds and algorithm version. The single tier+stars scoring contract and determinism are locked; numerical choices are not.
- Exact rank-star and profile edge validation; eligibility constraints beyond the approved profile fields and current member/access rules.
- Round Robin win/loss points, tie-break order confirmation and cross-group seed order.
- Permanent-delete capability and operator policy remain open. Archive restore and match result/schedule correction are server-guarded and revision-checked locally; complete capability-matrix review remains open.
- Reset BO inheritance must remain explicit in each match configuration; notification behavior is not approved.
- Scheduling values (WIB 20:00 start, BO1/BO3/BO5 planning slots 60/120/180 minutes, daily window through 00:00, 30-minute rest, one match per slot) are **proposed defaults**, not locked operational durations.

## Source-level risks to verify

- Round Robin completion now uses standings-derived resolution and fails closed when the format has no unique winner; focused standings/champion tests cover the behavior. Cross-group seed/tie-break policy remains open.
- The local admin detail projection now withholds registration candidates, waiting-list rows and audit activity from bracket-only operators while keeping selected locked participants available for match operations. Capability integration tests cover the boundary; staging/browser verification remains deferred.
- Legacy delete cascade is known to omit several room-linked tables; implement archive-first lifecycle and a complete impact preview before any permanent delete path.
- Historical schedule metadata is absent; unknown legacy schedule provenance must remain fixed during automatic planning until reviewed.
- Prior V2 docs described implementation as unauthorized and Grand Final Reset/defaults as open; those statements were corrected in the feature copy. Production remains unauthorized.
- Production has a completed legacy S2 DE bracket without reset and archived canonical RR/individual records with missing snapshots or thousands of scheduled-status rows lacking times/results. Preserve them; do not normalize or delete as part of V2 creation.

## Implementation gaps confirmed in the feature worktree

- Team preview/manual swaps/approval/lock and global primary/secondary matching are implemented locally. Domain, Convex, and the dev browser E2E cover 160 players / 32 full teams with deterministic assignment and role fallback. Staging behavior and broader distributions remain unverified.
- Canonical DE now renders separate Upper/Lower/GF1/Reset sections with within-section connectors, full-graph loser/winner labels and cross-section destination links. Actual responsive visual inspection and dense-bracket interaction remain required.
- Canonical schedule provenance, auto preview/apply, manual conflict preview, persistence after refresh, and member/admin display were exercised against dev. Broader full-format simulation remains open. Planning is bounded to 4,096 existing stage matches and a one-year horizon; larger stages require a reviewed policy.
- Grand Final 1 correction impact preview/confirm is implemented with revision/fingerprint validation and preservation of the original final result and reset schedule. Final backend browser E2E verified both Grand Final 1 winner paths and the mandatory reset path on development.
- The Vite visual fixture harness uses in-memory data and is rendering-only. The separate root route-smoke harness uses actual routes/UI and offline test adapters; its 49-route run is PASS with egress blocked. Those fixture modes do not prove persistence; the separate backend E2E provides that evidence for its listed scenarios.
- Full-stack browser E2E is PASS for the recorded development scenarios, including Clerk email-code UI sign-in and the existing custom admin login UI. The final suite also verified archive-state persistence/readback. Staging and release review remain open.
- Event creation and registration add optional fields/indexes and the V2 public functions are synced to the dedicated dev deployment. No production migration or deploy occurred. Reconcile the known staging index gap before any future staging deployment.

## Final local acceptance and release assessment — 2026-10-14

- **PASS:** Full local suite (4,259 tests), typecheck/Convex API contract, build, stable routes, environment safety, 49-route isolated smoke, and exact-dev Convex sync.
- **PASS:** Full authenticated backend/browser E2E for the recorded tournament lifecycle, balancing, bracket, scheduling, realtime, privacy and authorization scenarios. Cleanup readback found zero admin/access/session rows, zero E2E PIN attempts, and no event/player/profile fixtures. Four sanitized bootstrap audit records remain. Clerk test users are deleted; local E2E credentials and the bootstrap flag/function were removed.
- **PASS:** 90-screen visual acceptance at five widths after four isolated navigation-timeout retries. The retry metrics show zero blocked external origins, browser/runtime errors, overflow, broken images, or clipped controls. The archived overview fixture now renders team size 5 and 4/4 complete teams.
- **FAIL — baseline only:** Full lint remains 7,327 errors / 46 warnings versus 7,787 / 50 in the saved clean-HEAD baseline. Changed-source comparison reports no normalized new diagnostics and no added-line diagnostics.
- **FAIL — development dependency audit only:** 11 advisories (3 moderate, 8 high); the production-only audit reports zero. No dependency updates were attempted.
- **P1 / migration blocker:** Historical ownership mapping for Season 1, Season 2, 1vs1 and Friendly Match is incomplete. Preserve legacy read paths; live inventory is NOT VERIFIED because production access was not authorized.
- **P1 / release blocker:** Vercel staging binding and latest production deployment SHA are unverified. No staging deployment or staging browser E2E was authorized or performed.
- **P2:** The local Clerk Testing Token was removed. Clerk exposes no token-revoke endpoint and its exact expiry was not retained, so server-side expiration is NOT VERIFIED; no persistent test identity or local token copy remains.
- **P0:** None identified in the final local acceptance run.

**Staging recommendation: NO-GO.** Resolve the historical mappings and verify staging project/environment ownership, Convex schema compatibility, and Vercel binding under separate authorization before a staging review. Production remains unchanged and prohibited for this work.
