# Isolated Tournament V2 visual fixture

This standalone Vite harness renders the actual PLP Tournament Management pages, Bracket Match panel, bracket board, forms, dialogs, schedule controls, and CSS against deterministic local fixtures. Its Vite aliases replace the Convex client with an in-memory fixture client. It never reads `.env*`, production, staging, Clerk credentials, or the network for tournament data; mutations return fixture acknowledgements and do not persist. The four-team Double Elimination graph is generated with the production builder and uses the real 40-team logo catalog.

Start from the repository root: `node_modules/.bin/vite --config qa/tournament-v2/vite.config.ts`

Routes: `/?scene=list`, `/?scene=wizard`, `/?scene=detail&tab=overview`, `/?scene=detail&tab=participants`, `/?scene=detail&tab=format`, `/?scene=detail&tab=matches`, `/?scene=bracket`.

Screenshots from this harness prove rendered component layout only, not Convex persistence, member realtime, browser authorization, or a release build.
