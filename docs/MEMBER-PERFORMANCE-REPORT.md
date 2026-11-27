# Member performance report (MEMBER-PERF-001, PERF-02) — 2026-11-27

## Test environment
- macOS, Chromium (Playwright), 390×844 viewport, CDP CPU throttle 4×, network 150 ms RTT / ~2 MB/s.
- Production builds (`npm run build`) of two detached snapshots, served by the same static server
  with SPA fallback to `_shell.html`: **before** = `b105048`, **after** = `c9242ee`.
- No `.env` exists in this worktree or the canonical checkout, so builds run without Clerk/Convex keys:
  the app reaches its configuration screen. These numbers measure shell download/parse/first paint,
  **not** sign-in, OAuth or profile timing.
- 7 runs per path, medians reported. Lab metrics only; no real-user data.
- Scripts: `qa/member-redesign/perf/bundle.mjs` (bundle report), `qa/member-redesign/perf/lab.mjs` (timing).

## Bundle (production client)
| | before (b105048) | after (c9242ee) |
| --- | --- | --- |
| Initial entry chunk raw / gzip | 992,481 / 303,203 B | 631,639 / 189,685 B (−36% / −37%) |
| All JS raw / gzip | 3,162,296 / 963,181 B | 3,183,177 / 979,182 B (code moved to lazy chunks) |
| JS files | 166 | 192 |

Entry attribution (sourcemap, before): react-dom 177K, motion-dom 91K + framer-motion 28K,
@clerk/react 64K, router-core 59K, src/lib 57K, sonner 33K, admin shell/recovery 35K,
profile-form 19K + @radix-ui/react-select 19K, @phosphor-icons/react 22K, lucide-react 8K.

## Lab timing (median of 7)
| Path | FCP before → after | load event before → after | JS transferred before → after |
| --- | --- | --- | --- |
| /sign-in | 1812 → 1596 ms | 1381 → 1102 ms | 993 → 632 KB |
| /home | 1960 → 1808 ms | 1498 → 1224 ms | 1076 → 743 KB |
| / (landing) | 2672 → 2232 ms | 1403 → 1066 ms | 1109 → 818 KB |
DOMContentLoaded was flat (741→748, 750→749) except /home (787→993, within run noise at 4× throttle).

## Bottlenecks found
1. Root eagerly imported code that renders only on rare runtimes: the maintenance screen (framer-motion),
   admin recovery pages, and the Supabase member-recovery page (whole ProfileForm + Radix select).
2. **Artificial 800 ms minimum splash** on every Clerk-gated boot (`bootHoldElapsed`), even when Clerk was
   already loaded — hits re-login after logout, PWA relaunch and OAuth return. Not part of the
   `dcdf26b` race fix (that commit only changes runtime-client invalidation).
3. Profile path: one `getMyProfile` query gated on Clerk user — no avoidable waterfall found by review.

## Implemented
- `c9242ee` perf(app): lazy-load `PortalClosedScreen`, `AdminRecoveryPage`, `SupabaseAdminPendingRoute`,
  `MemberRecoveryPage` (Suspense fallback = existing loader). Canonical runtime
  (`VITE_PLP_CONVEX_RUNTIME=enabled`) never renders member-recovery, so no new fetch on the member path.
- `d1988d4` perf(auth): `getRootBootState` returns `auth_ready` as soon as the client is mounted and Clerk
  has loaded; the hold only chooses splash vs loading copy while Clerk loads. Test added first (red→green).
  Expected saving: up to 800 ms per boot when Clerk loads fast — **not measured** (needs real Clerk).

## Not changed (reviewed)
- Phosphor vs lucide: lucide is 8K in the entry (shared admin/public components), Phosphor 22K; both
  tree-shaken via selective imports. No duplication of the same icon set.
- Fonts: two woff2 files already self-hosted; not re-measured.
- auth-callback / app-launch timers are slow/timeout indicators, not delays.

## Not yet verified (needs authorized Clerk sessions + real env)
Cold/warm sign-in readiness with real Clerk, logout duration, logout→login form, Clerk init, Google/Discord
OAuth callback, token readiness, profile query duration, profile→Home, LCP/INP/CLS on real data,
PWA launch. External Google OAuth latency cannot be separated from app latency until then.

## Map provider change (OpenFreeMap, see docs/MAP-PROVIDER.md)
Initial entry unchanged (193,239 → 193,213 B gzip vs 9e046c4). MapLibre adds 299 KB gzip to the lazy
DistributionMap chunk plus a 162 KB gzip worker, loaded only on /map and /distribution-map.
