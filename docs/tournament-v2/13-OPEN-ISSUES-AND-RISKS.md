# Tournament V2 — Open Issues and Risks

**Updated:** 2026-10-13

## Phase A blockers

| ID | Status | Issue / impact | Next evidence/action |
|---|---|---|---|
| B-01 | PARTIAL | Bounded production inventory is complete and in `14-PRODUCTION-COMPATIBILITY-MANIFEST.md`; exact owner mapping for the named 1vs1 and Friendly Match records remains unresolved. Season 1 has no live bracket/history record. | Preserve all mapped sources. Ask the competition owner to map the 17 Agustus individual events and any external Friendly Match label before migration. |
| B-02 | DEFERRED BY USER | Staging frontend/Vercel binding remains unverified. The user directed this session to focus on implementation and defer the broken staging stage. | No staging deploy or smoke test. Resume only when the staging path is reopened; do not substitute production. |
| B-03 | RELEASE ONLY | Latest live production deployment SHA is unknown. Local canonical HEAD matches the supplied baseline, not independently verified Vercel provenance. | This does not block isolated local development. Verify before any future release; production deployment is not authorized. |
| B-04 | NON-BLOCKING / FALLBACK USED | Codebase Memory lists three projects, but not this feature worktree. No reindex was run; focused filesystem and document inspection supplied the required evidence. Local Vercel CLI/environment access remains unavailable. | No reindex or repeated MCP retry. Preserve Vercel release gates for a future release. |
| B-05 | PASS — OFFLINE ROUTE SMOKE | The two-stage Seatbelt runner builds the actual app with local Clerk/Convex fixtures, then serves it on an exact loopback port with CDP HTTP interception. External TCP/UDP probes, controlled browser HTTP, and browser WebSocket attempts are denied. All 49 critical routes hydrate with 0 runtime errors and 0 unexpected external browser attempts; auth callback and Room alias navigation pass. | Keep this as `ROUTE_SMOKE_ISOLATED`; do not treat it as persistent backend E2E. Rerun after any root/auth/routing/harness change. |
| B-06 | PASS — DEV CONTRACT SYNC | Dedicated `reza-pahlevi:teamsplitterplp:dev/tournament-v2` (`formal-peccary-255.convex.cloud`, Development) was synchronized after the final Convex helper extraction. The remote `notifications:listAdminUnreadPreview` query exists and rejects an invalid admin token with `ADMIN_SESSION_INVALID`; prior function-spec verification covered required V2 operations. | Keep staging/prod out of this task. Recheck compatibility before any future frontend deployment. |
| B-07 | PASS — BACKEND BROWSER E2E | Authenticated E2E used real Clerk development member sessions, custom PLP admin sessions, and persistent Convex development data. Registration/quota/waitlist, 160-player generation/lock, RR/SE/DE/GFR, schedule persistence, member visibility, realtime, and capability denials passed. The final helper-only query extraction passed focused/full tests and dev sync; browser E2E was not repeated after that extraction because actors and fixtures were cleaned. | Keep the result as `BACKEND_E2E_VERIFIED` for the recorded scenarios. Do not infer password-UI coverage, staging readiness, or release-candidate status. |
| B-08 | PARTIAL — AUTH UI / TEST TOKEN LIFECYCLE | Member authentication used Clerk's official `email_code` test helper, created a real dev session, and verified subject plus Convex JWT. Password UI login was not exercised. The Testing Token was cleared from local config; Clerk documents it as short-lived and exposes creation but no revoke operation. Exact expiry was not retained. | Recreate only a short-lived token for a future E2E run; never store it outside ignored mode-0600 config. |

## Development E2E identity and bootstrap record — 2026-10-13

- Existing admin storage is `admins` (custom username and PBKDF2-SHA256 password hash), `adminAccess` (required `clerkUserId`, role/status/capabilities), `adminSessions` (opaque custom-login sessions), and `adminAuditLogs`.
- `createAdminInvite` requires an active superadmin. `registerAdminWithInvite` creates an active admin but stores `clerkUserId: ""`. `requireAdmin` checks the admin session, its linked `adminId`, active `adminAccess`, and capabilities; it does not compare the current Clerk subject with `adminAccess.clerkUserId`. Therefore, a stored Clerk ID is currently metadata, not an enforced binding between Clerk identity and the custom admin session.
- Two Clerk `clerk_test` member identities were used. PLP admin identities were not Clerk identities: the actual system uses custom username/password sessions. One temporary Superadmin and one bracket-only operator were seeded with fixed server-side roles; the Superadmin bootstrap was a temporary internal operation with an exact dev-target guard and audit record. The bootstrap module and flag were removed after use. No anonymous public bootstrap endpoint remains.
- The temporary Superadmin bootstrap used an internal mutation with fixed server-side roles, exact dev-target and empty-state guards, and an audit record. The temporary source module and environment marker were removed after seeding; no anonymous public bootstrap endpoint remains.
- The full run created five namespaced dev events and bounded player/profile fixtures. Real Convex mutations and independent reads verified persistence. The private ledger reported `cleanupVerified=true` with no error; independent reads confirmed event, player, profile, admin, access, and session records absent.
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
- Grand Final 1 correction impact preview/confirm is implemented locally with revision/fingerprint validation and preservation of the original final result and reset schedule. Focused tests pass; rendered/browser verification remains blocked.
- The Vite visual fixture harness uses in-memory data and is rendering-only. The separate root route-smoke harness uses actual routes/UI and offline test adapters; its 49-route run is PASS with egress blocked. Those fixture modes do not prove persistence; the separate backend E2E provides that evidence for its listed scenarios.
- Full-stack browser E2E is PASS for the recorded development scenarios. The final unread-preview helper extraction was verified by 87 focused tests, 4,252 full tests, typecheck, dev sync, and an invalid-token remote probe; the full browser suite was not repeated after this internal refactor. Clerk password-UI sign-in, staging, and release review remain open.
- Event creation and registration add optional fields/indexes and the V2 public functions are synced to the dedicated dev deployment. No production migration or deploy occurred. Reconcile the known staging index gap before any future staging deployment.
