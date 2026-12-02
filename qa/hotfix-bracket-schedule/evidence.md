# Manual bracket schedule hotfix — 2026-12-02

Baseline canonical HEAD 608c1e8. Production reproduction used authenticated Admin UI,
read-only preview and a whitelisted database snapshot of the 12 published SQUAD CLASH
matches. No setTournamentMatchSchedule request was sent during reproduction.
Available weekday preview succeeds and enables Save; an occupied slot rejects with generic
capacity feedback; an excluded Saturday is incorrectly accepted. Persistence was not presumed
broken. production-before.json contains sanitized actual preview responses.

Regressions first failed for saved configuration hydration, local weekday enforcement,
missing occupying match keys, erased dirty draft during a revision change, revived historical
replacement consent, omitted squad revision and stale Tournament workspace editor input.
Focused scheduling/readback/Event Hub/timezone/access suite: 144 PASS. Typecheck initially PASS.

The fix keeps the existing scheduling engine and canonical persistence. It restores saved
stage configuration, uses defaults only without a policy, blocks excluded local weekdays,
identifies occupying matches, preserves failed-save drafts and requires fresh matching
previews after errors/revision changes. Explicit planner replacement and clearing remain.
No automatic rescheduling, bracket/results/participant changes, storage/schema migration,
member approval, squad approval, Hermes configuration, notification/calendar system or landing
changes. Per-match views share scheduledAt; event-level Jadwal/calendar anchors remain event-level.

DEV acceptance uses a published squad_v1 fixture with eight approved squads, two groups,
12 matches initially auto/revision 3, weekday-only policy and one real isolated Clerk test
identity. The harness waits for actual Admin browser Save/reload/navigation, then checks
canonical admin/public/room/authenticated member/Hub readback, manual preservation, audit,
unchanged results/participants/other times, and cleanup. No real member data is used.
An injected DEV-only rejected Save proved that the date/time and reason survive while the
old preview is removed. The browser uses localhost:5177, which is the existing allowed DEV
origin; 127.0.0.1 was rejected by the origin guard and no allowlist was changed.
An initial fixture timed out during that diagnosis and was cleaned. The audit assertion was
corrected to the existing canonical targetId field; identified orphan DEV QA audits were
verified and cleaned. No product persistence code changed for those harness mistakes.

Run the DEV harness with Node --experimental-transform-types, DEV public bindings,
CLERK_SECRET_KEY (sk_test_ only), CLERK_FAPI and SUPABASE_BIN (CLI 3.x). Credentials are written
only to an OS temporary mode-600 file and wiped at cleanup. The browser completion file
must identify the current fixture tournament. Final complete authenticated DEV acceptance PASS, including canonical targetId audit and fixture/credential cleanup (dev-acceptance.json). Final release/deployment evidence pending.
