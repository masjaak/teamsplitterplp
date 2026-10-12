# Tournament V2 development E2E

Run the real-backend browser suite with `npm run check:backend-e2e -- --spec scripts/e2e/tournament-v2.dev.spec.ts`.

The runner refuses production/staging Convex references, live Clerk keys, a deploy key, missing ignored test configuration, and missing test identities. It builds the actual app in `backend-e2e` mode with only the verified test publishable key and development Convex URLs. Build, preview, Node test workers, and Chromium run under loopback-only macOS Seatbelt profiles. Browser HTTPS and WebSocket traffic must pass through the authenticated local CONNECT proxy, which permits only the exact Clerk development frontend API and the dedicated Convex cloud/site hosts. Playwright request routing independently fails the test on every unexpected HTTP or WebSocket destination. The test token must be provisioned in `.env.e2e.local`; the runner never calls Clerk's shared `api.clerk.com` endpoint.

The spec should use the `test` and `expect` exports from `./fixtures`. The shared page fixture injects Clerk's Testing Token before navigation, blocks service workers, and fails on blocked destinations. Specs must assert persistent backend readback and place fixture cleanup in `afterAll`/`finally`; they must not use the offline route fixtures.

No development E2E spec or test identity is provisioned yet. Admin setup remains blocked pending explicit authorization for the one-time development-only bootstrap described in `docs/tournament-v2/13-OPEN-ISSUES-AND-RISKS.md`.
