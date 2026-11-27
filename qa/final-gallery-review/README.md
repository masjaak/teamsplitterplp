# Final Gallery and Reviews correction

Baseline: canonical production `c1191307eccf6123031e2f966d18a49023402858`,
deployment `dpl_6iRKxb9xoxcbQ3gjJ8xQThx5a5wP`. The baseline remains the rollback
reference. Source changes are limited to Gallery and the Reviews timer/focus lifecycle.
Shared story progress, Champions, Hall, Activity, Closing, backend and dependencies
are unchanged.

## Proven failure and focused fixes

`baseline/result.json` records four consecutive real production automatic transitions
(1 → 2 → 3 → 4 → 5), followed by a real mouse click selecting review 6. It remains
on 6 eight seconds later: focus stays on the dot, `:focus-visible` is false, and
`aria-live` becomes `polite`. The carousel's focus pause reason never clears after
pointer selection. The prior release checker explicitly blurred focus and missed it.

Pointer selection now clears only the transient focus reason; focus remains on the
same control. Keyboard focus, explicit stop, hidden/offscreen and reduced motion
keep their pause priority. One timeout reads the current review through a ref;
equivalent array/object renders cannot postpone the next transition indefinitely.
The seven-second reading interval and 180ms whole-story crossfade are unchanged.

Four failing regression tests were recorded before production changes: pointer
recovery, timer starvation during equivalent data renders, native three-slot empty
shell and single-photo artificial pin. All pass after the focused fixes. Additional
lifecycle coverage verifies offscreen pause/resume, keyboard/explicit pause priority,
record removal and timer/observer cleanup. Existing hidden/reduced tests remain.

## Design authority and content boundary

Exact source: https://app.pen.dev/s/AvbgUZRrHe-cQowMPpu0r8GvVlZ_7ROJu0D_U9aEEt8 .
Opened through the authenticated Pen application and read natively through MCP.
The source is `PLP REDESIGN WEB.pen`; Gallery frames `AybcX` (1440), `K5YB5` (390),
`I3eD6A` (1920), `hScjU` (1024), `DKZGR` (768). Native contracts `pMBim`, `Fs7Ap`
and review crossfade `P5zYw` were read. Exports are in local `native/`.

The linked native design itself contains pending photo slots, not member photos.
Current anonymous production data has 20 reviews and no `photoStories` field.
No photo was generated, copied from private storage, guessed or published. The
native three-slot shell, type sizes, thumbnail proportions and responsive navigation
are restored within the owner's fullscreen/glass/no-caption override. Empty slots
are noninteractive, hidden from assistive technology and labeled as unavailable;
one real status and community link remain accessible. Empty content exits naturally.

When published photos exist, the existing `PhotoStory` interface supplies `id`,
`label`, `description`, `altText`, public `imageUrl`, and optional `objectPosition`.
Three records receive three viewport lengths of travel plus the sticky viewport;
each slide including the final one holds before release, and reverse uses the same
physical progress. No shared motion utility was changed. The integration owner
must provide three authorized published records via the existing public
`photoStories: { status: "ready", items: [...] }` projection. No database/API
migration is included in this frontend correction.

## Reproduction and evidence

The QA-only fixture uses the current anonymous public review snapshot and three
synthetic color cards prominently labeled `QA ONLY`. `qa/` is excluded by
`.vercelignore` and is absent from the production import graph.

Start the installed Vite QA config on port 5186, then run:

```sh
node qa/final-gallery-review/diagnose.mjs
node qa/final-gallery-review/browser-check.mjs chromium
node qa/final-gallery-review/browser-check.mjs webkit
node qa/final-gallery-review/browser-check.mjs firefox
node qa/final-gallery-review/touch-check.mjs
```

`browser-check.mjs <engine> <url> <label> [auth-file]` also verifies a real deployed
URL. It records four automatic transitions without interaction, pointer navigation
and resumption without blur, automatic last-to-first looping, explicit pause and
reduced-motion manual selection. Real Gallery fixture recordings include entry,
all slides, final hold, release and full reverse. Mobile touch uses actual CDP touch
gestures, observes all three slides, crosses the natural release and reverses.

Both motion modes check 375, 390, 430, 768, 1280, 1440 and 1920 in each engine.
Native type size, viewport containment and overflow are asserted. All recordings
and screenshots stay local under the named output directories. Earlier failures
remain available; the initial Chromium 768 layout check failed, while a diagnostic
repeat with full rectangles passed without changing application layout. Native
tablet type then failed independently (46 vs 64px) and was corrected before final QA.

Final release identity, gate outcomes, Preview and public-domain recordings are
recorded in the separate final release report. A successful build alone is not
treated as interaction or native photographic parity.
