# Agent rules for this repository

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

## 3. Vercel build is atomic with Convex deploy

`vercel.json` runs:

```
npx convex deploy --cmd 'npm run build'
```

This pushes `convex/` (schema + functions) to the production Convex
deployment **first**, then runs the Vite build. Either both halves ship
together or the deploy aborts. A green Vercel deploy means Convex is in
sync.

Required Vercel environment variable: **`CONVEX_DEPLOY_KEY`** (Production
scope). Generate it once from the Convex dashboard:

1. Open <https://dashboard.convex.dev/> → your project.
2. **Settings → Deploy Keys → Generate Production Deploy Key**.
3. Copy the value. In Vercel: **Settings → Environment Variables → Add**
   - Name: `CONVEX_DEPLOY_KEY`
   - Value: the key you just generated
   - Environment: **Production** (and Preview, if you want preview branches
     to deploy to a Convex preview deployment too)
4. Save.

Without this env var, the Vercel build fails immediately and tells you to
set it. That's intentional — better to fail loud than to silently ship a
frontend that talks to a backend running an older schema.

The frontend env var `VITE_CONVEX_URL` should still match your production
Convex deployment URL (e.g. `https://mellow-ermine-742.convex.cloud`).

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
4. If `convex/` changed, the next deploy will push schema + functions via
   the Vercel build command. You don't need to run `npx convex deploy`
   manually — but you can, to test changes against the live prod backend
   before committing.
5. `git diff` — sanity-scan for accidentally-committed secrets / `.env`.

These are not optional. They have all caught real bugs in this codebase.
