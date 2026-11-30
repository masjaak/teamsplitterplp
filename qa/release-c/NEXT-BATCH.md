# Isolated next batch — 2026-11-30

Branch/worktree: `codex/release-c-auth-seen`, `/private/tmp/plp-release-c-auth-seen`,
based on canonical `25012ac`. No `.vercel/project.json`; DEV-only build bindings.
Canonical P0 release gate continues independently with its source unchanged.

## Member tracking reproduction

- Owner login is now accessible in Ego-Lite space 9, page p4, current DEV preview.
  Clerk loaded/signed-in username `daddymisswar` was verified without exporting tokens.
- An ordinary authenticated SDK/query request to DEV returned HTTP 200, status success,
  profile null. This is an authenticated Clerk account, not a verified DEV profile.
- UI remained at Loading profil lu Pak. Runtime watch diagnostics showed the profile
  query inFlight/stale with no published result. Temporary call tracing identified
  repeated `signedUsers:upsertCurrentUserSeen` and Realtime invalidations.
- All in-page diagnostics were restored; the page was navigated to public DEV root to
  stop repeated tracking. Authentication remains stored in the existing browser.
- Mounted regression: three rerenders with equivalent cloned Clerk User metadata
  produced four writes before the fix. Primitive dependencies reduce it to one;
  identity/metadata/path changes still write, admin/callback paths remain excluded.
- TDD: 1 failure + 5 passes before fix; 6/6 after. Focused auth/experience/runtime set
  99/99 PASS. Loader resolution after deployment is NOT VERIFIED; do not claim this
  resolves every cause of the loading screen.

## Pengumuman design + broadcast dialog

- Source frames Y53W53 and YluMy inspected. Page has compose/history anchors,
  audience disclosure, full-width form, native keyboard-operable image picker,
  self-test before broadcast review, and existing history/delivery controls.
- AlertDialog shows title/body/link/image and current recipient/device counts.
  Cancel retains draft; failure retains draft and idempotency key; success resets.
  Inputs are disabled during sending. No backend operation/recipient/cron/VAPID change.
- TDD: three review tests failed before implementation; keyboard file-picker test
  failed before replacing the label-only control. Local lifecycle tests PASS 3/3;
  announcement/architecture suite 59/59 PASS. Final polish rerun pending collection.
- Actual component fixture page and dialog captured at 1920/1440/1024/768/390/360/320,
  measured innerWidth exact, overflow 0. These are fixtures, not authenticated sends.
  Browser open/cancel only; no real notification, push or broadcast sent.
- Intentional adaptation: a Radix modal review instead of native confirm; audience
  diagnostics in a disclosure; draft stays mounted while following history anchors.
  Full Admin-shell fidelity and live upload/readback remain NOT VERIFIED.

Typecheck and DEV-bound build launched; collect `/private/tmp/plp-next-typecheck.log`
and `/private/tmp/plp-next-dev-build.log`. Full tests and required precommit gates
remain necessary before committing/integrating this worktree. Do not deploy it to
production or transfer production credentials/data into DEV.
