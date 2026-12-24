#!/usr/bin/env node
// scripts/check-stable-routes.mjs
//
// Fast structural guard: verifies the stable member-facing route files
// still exist. Catches an accidental delete/rename during admin or
// member-database work BEFORE it ships. Run in CI or pre-push.
//
// This is intentionally dumb + dependency-free — it only checks files
// exist. The behavioural contract (which route requires what auth) is
// covered by src/lib/stable-routes.test.ts.

import { existsSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");

// Stable member/public route files that must not vanish.
const STABLE_ROUTE_FILES = [
  "src/routes/index.tsx", // /
  "src/routes/profile.tsx", // /profile
  "src/routes/history.tsx", // /history
  "src/routes/inbox.tsx", // /inbox
  "src/routes/inbox_.$notificationId.tsx", // /inbox/:notificationId
  "src/routes/map.tsx", // /map
  "src/routes/jadwal.tsx", // /jadwal
  "src/routes/merch.tsx", // /merch
  "src/routes/merch_.$slug.tsx", // /merch/:slug
  "src/routes/room_.tsx", // /room -> /jadwal
  "src/routes/room.$roomCode.tsx", // /room/:code
  "src/routes/tournament.$tournamentId.tsx", // /tournament/:id
  // Admin routes that must keep loading (own AdminLoginGate auth).
  "src/routes/admin.tsx", // /admin
  "src/routes/admin_.database-member.tsx", // /admin/database-member
  "src/routes/admin_.member-verification.tsx", // /admin/member-verification
  "src/routes/admin_.review-approval.tsx", // /admin/review-approval
  "src/routes/admin_.community-settings.tsx", // /admin/community-settings
  "src/routes/admin_.landing-assets.tsx", // /admin/landing-assets
  "src/routes/admin_.backup.tsx", // /admin/backup (Backup Center)
  "src/routes/admin_.tournaments.tsx", // /admin/tournaments shell
  "src/routes/admin_.tournaments.index.tsx", // /admin/tournaments
  "src/routes/admin_.tournaments.new.tsx", // /admin/tournaments/new
  "src/routes/admin_.tournaments.$tournamentId.tsx", // /admin/tournaments/:id
  "src/routes/admin_.tournaments.rooms.tsx", // /admin/tournaments/rooms
  "src/routes/admin_.tournaments.legacy.tsx", // /admin/tournaments/legacy
  "src/routes/admin_.tournaments.legacy-tools.tsx", // /admin/tournaments/legacy-tools
  // Shell + gate that wrap member routes.
  "src/components/MobileShell.tsx",
  "src/components/RouteErrorBoundary.tsx",
  "src/lib/auth-view.ts",
];

const missing = STABLE_ROUTE_FILES.filter((rel) => !existsSync(resolve(ROOT, rel)));

if (missing.length > 0) {
  console.error("❌ check-stable-routes: missing stable route files:");
  for (const m of missing) console.error("   - " + m);
  console.error(
    "\nThese power member-facing pages. If you intentionally moved/renamed one,\n" +
      "update scripts/check-stable-routes.mjs + docs/STABLE_ROUTES.md.",
  );
  process.exit(1);
}

console.log(`✅ check-stable-routes: all ${STABLE_ROUTE_FILES.length} stable route files present.`);
