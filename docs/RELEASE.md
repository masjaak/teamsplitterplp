# Release validation

## Before deployment

Run the mandatory local gate from a clean worktree:

```bash
npm run release:check
```

The command stops on the first failure and runs typechecking plus the critical
Convex reference check, all unit/component tests, the production build, stable
route checks, a Chrome runtime smoke of critical routes, and `git diff --check`.
Chrome or Chromium is required; set `CHROME_PATH` when it is not installed in a
standard location.

## If the Convex contract changed

1. Run `npm run release:check` locally.
2. Deploy the compatible Convex schema and functions to the intended environment.
3. Verify every required production function exists in that Convex deployment.
4. Build and deploy the Vercel frontend.
5. Run the browser smoke against the deployed URL:
   `PLP_SMOKE_BASE_URL=https://<deployment> npm run check:route-smoke`.
6. Check browser console output and Convex logs.

Backend compatibility must land before frontend code that calls a new function
or requires a new payload field. This repository does not treat a successful
Vercel build as proof that Convex was deployed.

## If only the frontend changed

1. Run `npm run release:check`.
2. Deploy the frontend.
3. Run `PLP_SMOKE_BASE_URL=https://<deployment> npm run check:route-smoke`.

The smoke may reach an auth gate instead of private data, but it still fails on
blank output, fatal error-boundary copy, failed hydration, redirect loops,
uncaught errors, failed resource loads, and detectable failed Convex requests.
