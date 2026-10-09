# Agent rules for this repository

Admin architecture, tournament ownership/snapshot policy, and release invariants are
documented in `docs/architecture/admin-contracts.md`. Read that focused contract before
admin/tournament changes; audit evidence is in separate baseline and section-matrix files.
Application root and auth-shell ownership is mapped in
`docs/architecture/application-shell.md`.

These rules are enforced by tests and exist to prevent regressions we have
already paid for. Read them before changing any of: `convex/`, `src/lib/`,
`src/routes/`, `vercel.json`, `package.json`.

If your local agent runner has a separate rules file (e.g.
`~/Downloads/KUMPULAN SKILLS/agent_rule.txt`), follow that **in addition**
to this file.

---

## 1. Convex schema must stay flexible across deploys

**The single biggest source of "Server Error" pain is Vercel shipping new
frontend code while Convex backend is still on an older schema or function
set.** Avoid that, always.

Rules:

1. **New schema fields are `v.optional(...)` unless absolutely required.**
   Existing rows in production must continue to validate after a schema
   change — adding a required field to a populated table will break every
   row that doesn't have it.

2. **Reads are defensive.** When accessing a potentially-missing field,
   fall back: `row.createdAt ?? 0`, `row.timezoneLabel ?? "WIB"`. Never
   sort by an undefined field — that returns NaN and silently corrupts
   the order.

3. **Old fields stay around** until every reader has migrated. Removing a
   tracked field is a separate, explicit deploy.

4. **Convex module filenames are camelCase or snake_case** — no hyphens.
   Convex CLI rejects `bracket-pairing.ts` with `InvalidConfig`. Use
   `bracketPairing.ts` instead.

5. **Test files inside `convex/` end in `.test.ts`.** They are excluded
   from `convex/tsconfig.json` so the Convex CLI typecheck doesn't choke
   on Node-only imports like `node:fs`. Only vitest runs them.

## 2. User-facing errors use ConvexError

Convex sanitizes `throw new Error(...)` messages on production deployments
— the client receives the literal string `"Server Error"` instead of the
real message. To keep error toasts useful:

- **Server side (any file in `convex/` that exports `mutation`, `query`,
  or `action`):** `throw new ConvexError("...")`. Import from
  `convex/values`. Never `throw new Error(...)` for a user-facing message.
- **Client side (anywhere in `src/`):** `extractErrorMessage(err, fallback)`
  from `@/lib/errors`. Never `e instanceof Error ? e.message : "..."` —
  Convex sends the message via `error.data`, not `error.message`, and
  reading `.message` directly leaks the wire wrapper.

Both rules are enforced by static-scan tests:

- `convex/userFacingErrors.test.ts` — fails if a Convex module uses
  `throw new Error(`.
- `src/lib/clientErrorHandling.test.ts` — fails if any `src/` file uses
  `e instanceof Error ? e.message`.

## 3. Release validation and deploy order

`npm run release:check` is mandatory before deployment. Vercel currently builds
the frontend only; a green Vercel build does **not** prove that Convex is in
sync. If the contract changed, deploy and verify compatible Convex functions
before deploying the frontend. The canonical procedure is `docs/RELEASE.md`.

## 4. TDD — non-negotiable

- Failing tests written **before** production code.
- Regression test for **every** bug fix (including the ones in this file).
- Existing tests stay green. If a test "needs" to be deleted, it's a sign
  the contract changed; document why in the commit.
- `npm test` and `npm run build` both pass before any commit.

## 5. State machines are explicit

When code branches on a status / mode / phase value, document the full
transition table in a test fixture. Examples already in the repo:

- Room effective status — `convex/roomTime.test.ts` (priority order:
  archived > manual_closed > quota_full > match_started > deadline_passed).
- Bracket lifecycle — `convex/bracketPairing.test.ts` describes the
  pairing rules; bracket transitions are in `convex/brackets.ts`
  comments.
- Submission lock — `src/lib/submissionLock.test.ts` (absent ↔ present).

When you add a new state machine, add a similar test fixture **before**
implementation.

## 6. Workflow checklist before a commit

1. `npm test` → green.
2. `npm run typecheck` → clean.
3. `npm run build` → green.
4. `npm run check:route-smoke` → critical routes hydrate without runtime errors.
5. If the Convex contract changed, deploy and verify Convex before the frontend.
6. `git diff --check` and a manual diff scan for secrets / `.env`.

These are not optional. They have all caught real bugs in this codebase.

## 7. Permanent PLP production boundary

- Production PLP releases must originate only from `/Users/masjak/Developer/teamsplitterplp-hermes-release` on `production/plp-canonical`.
- The only production Vercel target is project `prj_q1DQnttZX1oNNRWi8UQlmuhRAZjZ` in team `team_E99dpe08xO9ya2nG299DLdit`, serving `pakloginpak.web.id`.
- Hermes-only releases must not modify public-site visual files or output. Set `RELEASE_SCOPE=HERMES_ONLY` for Hermes changes, `RELEASE_SCOPE=ADMIN_FEATURE_FIX` for non-visual admin fixes, and use `RELEASE_SCOPE=PUBLIC_UI_CHANGE` only for explicit public visual changes.
- Never use a stale release checkout for Vercel production deployment, and never repair a public visual regression by rolling back the repository or promoting an old deployment.
- Use a forward-port from the newest approved public visual source.
- Noncanonical checkouts must not retain production Vercel linkage.
- Every production deployment must pass `RELEASE_SCOPE=... npm run release:check`, including public desktop/mobile visual regression and the built-artifact contract.
- Legacy public implementations proven unreachable must be deleted rather than preserved as deployable alternatives.

## 8. Canonical feature integrity

- Canonical production features must be audited end-to-end from UI handler through backend persistence before being declared working.
- Forward-porting a feature requires its complete dependency graph, not only visible UI code.
- Do not preserve duplicate legacy implementations when the canonical replacement is proven and tested.
- Do not delete UNKNOWN code solely because static imports are absent; account for dynamic routes, Convex jobs, scripts, and runtime callers.
- Every admin upload feature requires persistence/readback regression coverage.
- Production release checks must detect frontend references to unavailable Convex functions.
- Broken production features are fixed forward in the canonical worktree.

Community showcase upload rules:

- New-record and existing-record flows must be tested independently when their persistence paths differ.
- Image upload is only considered working after upload → save → refresh → readback passes.
- Authenticated production state is authoritative when debugging admin-only features.
- When local upload tests pass but production fails, instrument the real boundary instead of repeating static audits.
- Champion Showcase entries support one desktop image and one optional mobile image unless the product model is explicitly expanded.
- Remove temporary diagnostics after the production failure is proven and fixed.
- Do not declare ACTIVE_WORKING from test coverage alone when the user still reproduces the production bug.
- Fix production bugs at the first proven failing boundary and avoid touching unrelated green code.

## 9. Registration and profile invariants

- Registration is healthy only after submit → persistence → destination render passes end-to-end.
- Expected registration/profile errors stay local to the form; they must not fall through to the global route error boundary.
- Responsive profile fixes preserve desktop behavior, profile business logic, and data contracts.
- Canonical enum values and human-facing labels are separate concerns; presentation fixes must not silently mutate stored enums.
- Bug-fix tasks modify only the first proven failing boundary and directly required dependencies.
- Mobile avatar centering is validated against the actual containing block, not inferred from text alignment.
- Desktop profile layout changes use structural grid/container rules rather than one-off positional patches.
- Authenticated responsive UI is validated on mobile and desktop before being declared complete.

## 10. Public homepage responsive rules

- Homepage mobile fixes preserve the approved desktop visual baseline.
- Responsive homepage fixes use structural layout rules instead of negative-offset patches.
