# PLP V02 frontend evidence

Open comparisons.html and comparisons-mobile.html locally to review the native/browser section pairs. Full-page captures, actual-root Hero captures, normal/reduced-motion states and before images are under screenshots/.

The native files were inspected through Pen CLI 0.3.17 in the preceding recovery pass. references/ contains copies from the current exports-v02 family. Source node IDs and approval provenance are in ../../LANDING_DESIGN_SOURCE_MAP.md.

preview.tsx supplies typed QA projection data to the actual PublicLandingContent. This HTML entry lives outside the production route tree and is never included in the production build. The two-city/five-member map projection is a QA specimen. The second review is labeled as test content. Product and champion images are existing PLP reference assets. Gallery photography remains unavailable.

To repeat captures, start the existing app preview on loopback port 5194, then execute capture.mjs through the Playwright browser_run_code_unsafe callback tool. It fulfills only the QA HTML navigation request because TanStack Start owns HTML routing. The component modules and assets still come from the normal Vite server. interactions.mjs runs after capture.mjs installs that narrow QA route handler. Count variants use the QA page fragment #count=0, #count=1, #count=2, #count=5 and #count=20 and reload the specimen. Collection states can be reviewed with `?activity=empty`, `?activity=loading`, `?activity=error`, and the matching `gallery` values; `?gallery=image-failure` tests broken media. These controls are in this isolated QA entry only; the production application contains no count or state override.

`gallery-visual-qa.mjs` captures Gallery stage and selector images in normal motion at six viewport widths, active/transition states, keyboard focus, emulated touch input, and the reduced-motion fallback. Its transition screenshot uses QA-only solid colors and is explicitly not PLP photography. The stable complete-page screenshots remain the reduced-motion set because sticky scroll animations cannot be represented faithfully by one normal-motion full-page capture.

logs/ records automated gates. responsive.json and interactions.json record browser measurements. Preview fixtures and offline route smoke do not establish live backend compatibility or production acceptance.

Final results are in ../../LANDING_QA_REPORT.md. The current focused Landing set passed 80 tests, the full suite passed 4,406 tests with two workers, typecheck and production build passed, and isolated route smoke hydrated 49/49 routes. Empty-state and image-failure captures are under screenshots/empty-*.png and screenshots/gallery-image-failure-{390,1440}.png. No QA specimen identifiers were present in the production asset bundle.
