# PLP backend migration — verified state (20 Nov 2026)

This is a dated evidence checkpoint for `migration/plp-supabase-r2`. It does not authorize production cutover or alter `plp_migration.cutover_gates`.

## Data and infrastructure

- Supabase DEV `rlbyswuwtbhssbicgeao` and PROD `suvtgnqkjbafvaqcnpes` are `ACTIVE_HEALTHY`.
- Both contain 71 registered/reconciled source collections, 63,571 raw and compatibility rows, 61 populated collections, 10 empty collections, and 137 verified R2 registry rows with hashes. The original 17 Nov snapshot remains the data source; only 10 collections have typed projections, 4,303 rows total, while 61 are raw-only.
- Private local preflight matched the pinned 71-table inventory: 63,571 application documents and 137 storage metadata rows, using schema reference `1ed06ec34e4523291b8a643619aff405659637a2`.
- The local comparator reports 0 inserts, 0 updates and 0 deletes between the 17 Nov snapshot and the available 18 Nov observation. The separate binary comparison also found 137/137 unchanged objects and 166,028,343 bytes in both archives. This is not a final delta sync: the source was not write-frozen and no 19 Nov export is available.
- Cloudflare `plp-media-dev` and `plp-media-prod` each list 137 objects / 166,028,343 bytes. Both have `r2.dev` disabled and no custom domains. The database media ledger has no missing hashes.
- The DEV room registration runtime added typed fields omitted by the initial projection and backfilled them from the immutable compatibility snapshot. The safe public room roster projection contains 412/412 room-linked players; a sanitizer check found zero email/phone-like display values. PROD was not changed.

## Implemented on the migration branch

- Delta reports separate the 71 application collections / 63,571 documents from `_storage` metadata. Tests cover changed storage counts without folding them into document totals.
- Local Supabase CLI config trusts only the Clerk DEV issuer. Current Clerk DEV and PROD configs both include `session.claims.role=authenticated`; hosted Supabase TPA registration and a freshly issued session test are still missing.
- A private R2 landing-image proxy and service-role-only lookup were added. The DEV migration assigned seven random aliases to active public landing images. The function is not deployed, the app’s media callers still use Convex, and a real R2 byte GET was not tested because the required R2 read-only credentials are not configured.
- A private Hermes/Guardian queue and attempt ledger were added with atomic claim, 90-second leases, six attempts, backoff, stale-lease checks, dead-letter handling and an in-handler worker secret. The DEV queue tables are empty; both dispatcher controls remain `legacy_convex`, disabled, epoch 0. The function is not deployed. No Baileys sender/idempotency contract, cron producers or feature-level controls are implemented.
- The `/jadwal` route uses a staging-only Supabase REST query and room-projection Realtime invalidation; production keeps its Convex path. A private DEV trigger migration synchronizes room and valid-player-count changes; an actual WebSocket received its insert event and the synthetic room was removed. The SDK remains pinned at `@supabase/supabase-js@2.119.2`.
- A DEV-only `plp_submit_player_to_room_v1` transaction now locks the room row, checks portal maintenance, deactivated Clerk identities, V2 member-only tournaments, schedule, capacity and duplicate nickname, then writes the player. The public roster projection exposes only sanitized display fields and is updated by private-table triggers. An anonymous PostgREST smoke passed insert, sanitized roster read, room count refresh and the room-projection Realtime update; all test rows were removed.
- `src/features/room/RoomRegistrationPage.tsx` and its data hook can use Supabase room/roster reads and the registration RPC when `VITE_PLP_SUPABASE_ROOM_REGISTRATION=true`. The flag is enabled only on the protected CLI preview; the project environment and production remain unchanged. Other room features still use Convex. Native Clerk-to-Supabase TPA and real Clerk JWT tests remain missing. A direct `plp_public_room_players_v1` Realtime event was not observed in the PostgREST smoke; registration currently invalidates from the room-projection event, which passed.
- A narrow `plp_public_portal_status_v1` RPC exposes only portal status/message/subtext from private DEV settings. Its anonymous contract is covered by the preview preflight. `PortalGate` will use it only with the separate `VITE_PLP_SUPABASE_PORTAL_STATUS=true` opt-in; that flag remains off until the matching admin settings writer is migrated, so an imported snapshot cannot override live Convex admin changes.

DEV-only migration history currently includes `plp_public_media_lookup` version `20261119121749`, `plp_hermes_worker_runtime` version `20261119132258`, `plp_public_rooms_realtime` versions `20261119142916`, `20261119143053`, and `20261119144302`, `plp_public_rooms_live_projection` version `20261119154144`, `plp_room_registration_runtime` version `20261119160437`, and `plp_public_portal_status` versions `20261120013555` and `20261120013712`. The portal-status migration was applied twice through the connector; the idempotent replacement left one function/grant definition and no data changes. Preserve duplicate history rows and do not run unattended `supabase db push`; the existing DEV/PROD migration histories already diverge.

## Release gates

The canonical DEV and PROD gate tables both show **4/11 passed**:

- Passed: `source_identity_verified`, `raw_snapshot_import`, `core_domain_projection`, `r2_file_bytes_verified`.
- Blocked: `all_collections_modeled`, `clerk_auth_rls_verified`, `app_backend_replaced`, `hermes_guardian_jobs_verified`, `source_deltas_synced`, `full_e2e_regression_verified`, `rollback_plan_verified`.

The source inventory still finds 117 frontend files, 187 Convex backend files, 337 client operations across 41 modules, and 512 registered Convex backend operations. No zero-Convex-runtime claim is valid.

## Verification and production state

- PASS: 4,394/4,394 Vitest tests; `npm run typecheck`; `npm run build`; `npm run check:env-safety`; and the isolated offline route smoke (49/49, hydration/runtime checks). The local build preflight reported `SKIPPED_OTHER_BUILD`; the protected preview build performs the DEV Data API preflight. The earlier 65 Python migration tests and 11 Node migration contract tests were not rerun on 20 Nov.
- PASS: media lookup SQL rollback test and worker migration fail-closed checks on DEV. The worker transport and scheduler were not exercised.
- PASS: the live-room projection SQL contract passed in a rollback transaction; live DEV Realtime received an `INSERT` caused by a private `plp_domain.rooms` write. The temporary source and projection rows were deleted; projection count returned to 8.
- PASS: the room-registration SQL contract passed in a rollback transaction. A live anonymous PostgREST request wrote a player, read the sanitized public roster, observed room count `1`, and received the room-projection Realtime update. The temporary room/player rows were deleted; current DEV roster/projection counts are back to snapshot values.
- PASS: the public portal-status RPC privilege/scope contract and eight preview Data API probe tests passed. The RPC returns only the three public portal-copy values. The latest protected-preview Vercel build’s anonymous Data API preflight passed with `portalStatus=PUBLIC_FIELDS_ONLY`.
- NOT VERIFIED: authenticated Clerk JWT acceptance, RLS authorization with real isolated Clerk sessions, full browser execution of the Supabase registration flag, and direct Realtime events from the public player table.
- PASS: the live production homepage and `/turnamen` returned HTTP 200; Vercel reports no runtime-error clusters in the last 24 hours. Production remains on Convex.
- PASS: protected Vercel Preview [`teamsplitterplp-qhj6au0rl-masjaaks-projects.vercel.app`](https://teamsplitterplp-qhj6au0rl-masjaaks-projects.vercel.app/) `dpl_5YPagcBNkZ8XMJkK5h8RRGxM1Ai3` is `READY`, with Vercel Authentication enabled for Preview only, no production alias, and target `null`. Its build passed the DEV Data API preflight: rooms 8, reviews 72, tournament cards 8, anonymous member profile denied, and scoped portal-status RPC. The registration flag is enabled in this protected preview; the separate portal-read flag is unset until a matching admin writer exists. The CLI ran from a clean worktree at `f77adb5` and received `VITE_BUILD_SHA`; Vercel still reports `source=cli` and empty deployment metadata, so the exact deploy-to-commit link is NOT VERIFIED. `vc curl` returned HTTP 200 for `/jadwal`, but only the SPA shell; browser-level route execution remains unverified.
- NOT VERIFIED: authenticated Clerk→Supabase RLS, full feature E2E on Supabase, R2 byte serving, live worker delivery/recovery, final source synchronization, and rollback rehearsal.
- NOT DEPLOYED: the new media and Hermes/Guardian Edge Functions are not deployed; the registration flag is enabled only for this protected preview. No production database, bucket, domain, scheduler or app traffic was changed.

## Cutover decision

Do not cut over. Seven gates remain blocked, the source is not frozen, production data has not been synchronized from a fresh export, native Clerk TPA and authenticated authorization are unverified, no new dispatcher is deployed, and rollback has not been rehearsed. Production traffic, production database and production R2 buckets were not changed.
