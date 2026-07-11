# Stable Routes — Do Not Break Casually

This file is the contract for the **member-facing and public routes**.
Admin / feature work must not silently break these. If you must change
one, follow the rules at the bottom.

## Route contract

| Route                  | Auth level                                                     | File                            | Notes                                                                                                                                                                                                             |
| ---------------------- | -------------------------------------------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                    | public (signed-out → SignUp card) / member home when signed-in | `src/routes/index.tsx`          | Home tab. Community stats + tournament CTA.                                                                                                                                                                       |
| `/jadwal`              | signed-in member                                               | `src/routes/jadwal.tsx`         | Tournament/room list.                                                                                                                                                                                             |
| `/map`                 | signed-in member                                               | `src/routes/map.tsx`            | Member distribution. Reads `memberDirectory.getMemberDistributionFromDatabase` (needs that fn + `memberDatabaseRows.by_status` index deployed to the env).                                                        |
| `/history`             | signed-in member                                               | `src/routes/history.tsx`        | Static page, **no Convex call**. If it breaks, the cause is the shell (`MobileShell`) or a stale bundle, not this file.                                                                                           |
| `/profile`             | signed-in member                                               | `src/routes/profile.tsx`        | Core profile uses `profiles.getMyProfile` (stable). Add-on sections (badges/history/member-link) query newer fns and are wrapped in silent `RouteErrorBoundary` so a backend error can't take down the core page. |
| `/room/:code`          | public (registration form)                                     | `src/routes/room.$roomCode.tsx` | Anonymous registration must keep working.                                                                                                                                                                         |
| `/sign-in`, `/sign-up` | public auth                                                    | handled in `__root.tsx`         | Signed-in members are bounced to `/`.                                                                                                                                                                             |
| `/admin/*`             | admin (own `AdminLoginGate` + `adminToken`)                    | `src/routes/admin*.tsx`         | Bypasses the Clerk gate (see `isAdminPath`).                                                                                                                                                                      |

## Guards that protect these routes

- **`src/lib/auth-view.ts`** — `isAdminPath()` / `isAuthPath()` classify routes.
  `__root.tsx`'s `SignedInWithProfileGate` uses them. A member route must
  never be classified as admin or auth.
- **`src/components/RouteErrorBoundary.tsx`** — wraps `<Outlet>` inside
  `MobileShell` so one page's render error shows a fallback **without
  killing the bottom nav**. Also used (with `fallback={null}`) around
  non-critical profile add-on sections.
- **`src/lib/stable-routes.test.ts`** — locks the classification contract.
- **`scripts/check-stable-routes.mjs`** — verifies the route files exist.

## Known failure mode: stale backend (NOT a frontend bug)

If `/map` or `/profile` add-on sections show "kendala"/empty on an
environment, the usual cause is the **Convex deployment for that env is
behind the frontend** — the function exists but throws "Server Error"
because its table/index isn't in that env's deployed schema. Fix by
deploying current code to that Convex deployment, e.g. staging:

```bash
CONVEX_DEPLOY_KEY=<staging-key> npx convex deploy --yes   # hardy-panther-832
```

Verify which deployment an env hits before blaming code:

```bash
# probe a no-arg public query against a deployment URL
node --input-type=module -e "import {ConvexHttpClient} from 'convex/browser'; \
const c=new ConvexHttpClient('https://<deployment>.convex.cloud'); \
c.query('memberDirectory:getMemberDistributionFromDatabase',{}).then(()=>console.log('ok')).catch(e=>console.log('ERR',String(e).split('\n')[0]))"
```

## Rules before editing a stable route

1. **Reproduce the bug first** and state the exact cause (don't guess).
2. **Confirm the cause is in the frontend**, not a stale backend deploy
   (use the probe above).
3. Add or adjust a test in `stable-routes.test.ts` (or the route's own
   test) BEFORE changing behaviour.
4. **No broad refactors.** Touch only what the bug requires.
5. Member add-on sections that call newer backend functions must be
   wrapped in `<RouteErrorBoundary fallback={null}>` so a backend
   mismatch degrades gracefully instead of crashing the page.
6. Never make `isAdminPath()` greedy enough to match a member route.
