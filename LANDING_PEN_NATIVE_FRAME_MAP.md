# Landing Pen Native Frame Map

Verified 2026-11-24 through the authenticated Pen.dev MCP connection. Native `.pen` documents were read through Pen tools only; source documents were not edited. Selected reference exports are stored in `qa/landing-pen-sync/native/`.

## Source priority

1. The owner's Gallery direction dated 2026-11-23 (repeated in PR #11 and the prior handoff) overrides the older inset V02 Gallery frames.
2. `PLP-Landing-Middle-Sections-V02.pen` is the approved current middle-page composition and section order.
3. `PLP V06.1.pen` is the approved Hero/Hall and locked closing source.
4. `PLP-Landing-Button-Lab-V01.2.pen` supplies the protected Join/Liquid button states.
5. The separate Hall Portal V01 document is historical geometry evidence; the current portal-to-editorial boundary is in Middle Sections V02.
6. `plp-motion-lab-v06.3-G/` is a local runtime prototype, not a native design document. It informs the Hall motion implementation only; its Member App/Seasons middle page is not used as the current Landing design.

## Native frame to production component map

| Native source path                                                                                        | Frame ID and name                                                                                                                                                                                                                                     | Approved version                                                   | Production target                                                                 | Visual / motion requirements                                                                                                                                                                                                                                                                                                                       | Responsive / asset references                                                                                                                           |
| --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/Users/masjak/Documents/PAKLOGINPAK/plp-landing-middle-sections-v01/PLP-Landing-Middle-Sections-V02.pen` | `xBzhO` “01 / Approved Consolidated Information Architecture”; `q5FeX` “00 / Existing vs Reference Audit / V02”                                                                                                                                       | Current V02 IA and revision audit                                  | `LandingPageContent.tsx`, `PublicChrome.tsx`                                      | One order: Navbar/Hero/Hall → Community → Activity Cards → Member Gallery → Map → Champions → Merchandise → Testimonials → locked Closing/Footer. No separate Upcoming Events list or Member App showcase; Passport stays a compact `/profile` utility.                                                                                            | Full middle flows `zuN3r` (1440), `SVoRo` (tablet), `l064k` (390).                                                                                      |
| Same Middle Sections V02 document                                                                         | `rskXo` “03 / Activity Cards / 3 visible CMS specimen / 1440”; `HIGPr` “03 / Activity Cards / 3 visible CMS specimen / 390”; `i4lYo` “03 / Dynamic Activity Cards / Counts and responsive layouts”; `gfmMP` “06 / Card Stack Motion Storyboard / A–F” | Approved Activity cards                                            | `LandingActivityCards.tsx`, `activityFrame.ts`                                    | Desktop uses three overlapping full cards; cards enter from bottom toward center and reverse; destinations remain usable; mobile uses the approved stacked flow. Production content must be published records or clearly identified authentic archives.                                                                                            | Desktop/mobile frames above; current archive art: Pak Sparring, Perang Bintang, Charity Match. CMS collection remains unwired.                          |
| Same Middle Sections V02 document                                                                         | `rxYu9` “04 / Kegiatan Member Gallery / 1920”; `S7yH8` 1440; `cuD9C` 1024; `TymLC` 768; `AEO5j` 390                                                                                                                                                   | Older V02 Gallery frame set; outer inset/caption layout superseded | `LandingPhotoStories.tsx`                                                         | Keep V02 typography, voice, selection behavior, and motion. The 2026-11-23 owner revision replaces the inset gray stage, upper-right selector, and visible story caption with a full-bleed viewport-height stage, upper-left heading, and clear glass selector.                                                                                    | Five old responsive Gallery frames document provenance only. No authorized member photography was found.                                                |
| Same Middle Sections V02 document                                                                         | `NRQxO` “05 / Community Map / 1440”; `SiKbc` “06 / Hall of Champions / 1440”; `Pvrzq` “07 / Official Merch / 1440”; `pUI0r` “08 / Testimonials / 1440”                                                                                                | Approved middle sections                                           | `CommunityMap`, `LandingChampions`, `MerchandiseEditorial`, `EditorialReviews`    | Preserve each section's approved composition and honest loading/unavailable state. Use only real public aggregates, published champion/product records, and approved reviews.                                                                                                                                                                      | Desktop references pair with the responsive full-flow frame `l064k`; components retain mobile CSS variants.                                             |
| Same Middle Sections V02 document                                                                         | `C263QX` “04 / Portal to Editorial / Existing geometry / 1440”; `pBUbo` “04 / Responsive Portal / 768”; `ypJ0y` “04 / Responsive Portal / 390”                                                                                                        | Current V02 Portal boundary                                        | `HallPortal.tsx`, `hall/hallPortalRuntime.ts`                                     | Same Hall enters Community through one reversible mask. Portal landmarks are p0, p0.3, p0.5, p0.7, p0.85, and p1; no detached second Hero or competing scroll controller.                                                                                                                                                                          | 1440, 768, 390. The V02 p0.5 frames are `HSqTJ` (desktop) and `f83ahb` (responsive 768).                                                                |
| `/Users/masjak/Documents/PAKLOGINPAK/plp-motion-lab-v06.1/PLP V06.1.pen`                                  | `sX9TQ` “PLP / V06 / Hero Desktop”; `G3ysfz` “PLP / V06 / Hero Mobile”; `zW84n` “PLP / V06.1 / Hero interaction specification”                                                                                                                        | V06 Hero, V06.1 motion specification                               | `HallPortal.tsx`, `public/assets/plp-hall/runtime/scene-state.mjs`, `hero-3d.mjs` | One native scroll controller drives Hall, Trophy, card/rank layers, and background. S0 0–15% intro; S1 15–45% expansion; S2 45–75% full stage/focus; S3 75–90% hold; S4 90–100% native exit. Pinned travel is 210svh desktop/tablet and 110svh mobile, followed by a one-viewport exit. Reduced motion uses the static composition in normal flow. | Hero frame sizes 1440×900 and 390×844. Actual GLB Hall, Trophy, and flag remain live runtime assets.                                                    |
| Same V06.1 document                                                                                       | `EDlxO` initial, `jtCCW` partial, `e8yi6X` full, `o1uGc9` immersive, `SnYQg` exit; `UFWvX` and `ncyql` mobile storyboards                                                                                                                             | V06.1 Hero states                                                  | Hero progress and Portal handoff                                                  | Intro copy exits before the full Hall hold; Trophy reveal and final native release remain connected to the same progress.                                                                                                                                                                                                                          | Desktop and mobile storyboard frames.                                                                                                                   |
| Same V06.1 document                                                                                       | `TD7LK` “Approved closing / preserved from V05”; child `pyTH1` “Final CTA / yellow takeover destination”; stage frames `fAZkH`, `m1mhy`, `X9kl3l`, `K1ywr3`; mobile `PEUJG`, `Z4PnaS`, `WyiQa`, `dBZdD`                                               | Locked closing/footer and V06.1 state sequence                     | `FinalCta`, `PublicFooter`                                                        | Kinetic statement → PLP mark → yellow circle takeover → final invitation. Preserve the approved copy, sign-up action, sign-in utility, and compact footer.                                                                                                                                                                                         | Desktop 1440×900 and mobile 390×844. Existing monochrome asset `plp-assets/v05/mark-mono.png` is copied to `public/assets/plp-hall/hero/mark-mono.png`. |
| `/Users/masjak/Documents/PAKLOGINPAK/plp-hall-portal-design-v01/PLP-Hall-Portal-Section02-V01.pen`        | `UgCwQ` p0 stable; `GK6gt` p0.3 origin; `CAUdr` p0.5 expansion; `fE2ZW` p0.85; `FkYPt` p1; mobile `DrXq1`, `ZXrCb`, `RPyBn`, `aWWEv`, `UWQ8s`                                                                                                         | Historical Portal proposal/export set                              | Portal geometry reference only                                                    | Confirms the portal envelope and reveal geometry. It is not the source for the current page order or Gallery redesign.                                                                                                                                                                                                                             | Desktop 1440×900 and mobile 390×844; tablet frames `NEGJS`, `KePJI`, `davax`.                                                                           |
| `/Users/masjak/Documents/PAKLOGINPAK/plp-landing-button-lab-v01/PLP-Landing-Button-Lab-V01.2.pen`         | `RYaUK` Join; `TtmdI` Liquid                                                                                                                                                                                                                          | Protected V01.2 button revision                                    | Hero and closing CTAs                                                             | Keep default, hover, pressed, focus, and disabled states with functional destinations.                                                                                                                                                                                                                                                             | Shared desktop/mobile component variants.                                                                                                               |

## Latest owner correction — Champions media

- Keep the Landing composition and its editorial hierarchy from Middle Sections V02 frame `SiKbc`; keep published `communitySettings.championShowcases` slides as the first choice and `/history` as the archive destination.
- Use the latest verified current-season artwork from `PLP-Member-App-V01.3.pen`, frame `ibCf3` (“PLP / Carousel / Season Champions”). Its native metadata identifies the authenticated Season 3 Champion showcase as Kerja Bakti Turtle; the image node is `b7cxH`, source asset `assets/v01.2/season-3-champion-kerja-bakti-turtle.png`, and published storage record `69498a9d-87ad-4d3d-8727-714b493f6687`.
- The source PNG is 1672×941, 2,929,251 bytes, SHA-256 `cb30e1c87810b840d90329a293d8655cf494ff9a2eab583d8d0fe51f6d007222`. Production uses a pixel-identical lossless WebP derivative at `public/images/landing-a/season-3-champion-kerja-bakti-turtle.webp` (2,218,816 bytes, SHA-256 `ad00afc6b489ac3fa51ad8ced948fe9a9fe70458656a98a2f019edd2e0d78db9`).
- V06.1's internal Champions frame `aElqM` points to `plp-assets/v06/champion.webp`, which has the same SHA-256 as the rejected Season 2 archive (`5a7d2be933c3d91ad5441d80bb71e61ea6b16f900b2a99ba57cf7ab5dc4bbb85`). It is not used as the current-season fallback.
- The local Reviews motion fixture uses only the three exact public quotes/attributions in V06.1 `CONTENT.md`: `@omoiyari`, `@sahidatmojo`, and `@r_u_l_l_y9979`. They remain QA-only and are not part of any public CMS payload.

## Assets and data boundaries

- Hall models: `public/assets/plp-hall/models/hall-new-v3-{mobile,desktop}.glb`, `trophy-polished-v2.glb`, and `flag-polished-v2.glb`; Draco files remain under `public/assets/plp-hall/draco/`.
- Hero poster fallbacks: responsive `hall-v063c-*` WebP files. They are used for reduced motion or actual WebGL failure, not as the normal-motion default.
- Hall emblem textures: the same 40 authentic PLP identities from `public/team-logos/`, delivered to the Hall through 512px-max WebP derivatives under `public/team-logos/optimized/`. The original PNGs remain untouched for other consumers.
- Activity cards use the existing archive posters through Vite URL imports. They do not assert current event publication.
- Gallery has no authorized member photos or published story collection. The empty glass shell contains no sample stories or photography. The existing Ngobrol Santai composite remains labeled as an archive in Community and is not used as Gallery photography.
- The current public summary does not include regional city rows, published Gallery stories, champion showcases, or a merch catalog. These are integration-owner dependencies; this frontend does not create those records.

## Ambiguities

- No V06.3-F or V06.3-G `.pen` was found. V06.1 is the latest inspected native Hero/Hall specification; V06.3-G is an implementation prototype only.
- No native Gallery frame supersedes `S7yH8`/`AEO5j`. The owner direction from 2026-11-23, restated in this task, is the source for the latest Gallery outer layout.
- No backend CMS projection was added or changed. The exact public fields still needed for Gallery, per-region map data, current Champions, and merch remain with the integration owner.

## Issue 21 correction — 2026-11-27

Native Middle V02 was reopened through authenticated Pen MCP, including Gallery
`rxYu9`, `S7yH8`, `cuD9C`, `TymLC`, `AEO5j`, Champions `SiKbc`, and Reviews
`pUI0r` / `MrDJt` in `l064k`. No newer Testimonials composition was present.
Owner fullscreen and autoplay feedback supersedes older static/mobile/no-autoplay
motion annotations; native typography, artwork panel, padding and attribution remain authoritative.

- `LandingPhotoStories` and `LandingChampions` share `useStoryScroll`: one viewport
  of travel per actual story, final hold, reversible progress and anchored manual
  selection. Empty Gallery remains fullscreen in normal flow. Reduced motion and
  content taller than the viewport use accessible manual selection in normal flow.
- Champions fills a 100svh dark stage. The bordered artwork treatment is confirmed
  by `SiKbc`, rather than inferred from an implementation screenshot. Native member
  V01.3 `ibCf3`, `v1bm9`, and `j2mXhj` verify the approved Season 1–3 assets:
  Push Rank RT, Kredit Immortal, Kerja Bakti Turtle. Landing order is 1 → 2 → 3,
  as explicitly requested, with `/history` retained.
- Reviews retains native quote/byline geometry and 180ms whole-story crossfade.
  Manual navigation resumes after transient focus/visibility stops clear; explicit
  pause/resume remains available to keyboard and screen-reader users and appears
  on keyboard focus only. Resting a pointer over the quote does not permanently pause it.
- The owner authorized the one-field public RPC correction. Avatar identity is
  resolved inside the existing consent/publication boundary by exact author ID,
  with only the public Clerk image URL projected. Author IDs/private profiles are
  never sent to the browser. RLS, Clerk and R2 configuration are unchanged.
- The owner chose to skip sourcing unavailable Gallery media. No photographs or
  CMS records were fabricated. QA-only synthetic slideshow media stays under `qa/`,
  excluded from Vercel deployment and the production import graph.

Current evidence and limitations: `qa/issue-21/README.md` and comparison viewer.

## Final Gallery / Reviews correction — exact shared document, 2026-11-27

The owner-linked source was opened successfully in the authenticated Pen browser:
https://app.pen.dev/s/AvbgUZRrHe-cQowMPpu0r8GvVlZ_7ROJu0D_U9aEEt8 .
Its native document is `PLP REDESIGN WEB.pen`, local authenticated URI
`file:///Users/masjak/.pencil/documents/20de90da-9f36-4446-b9f6-a9ecc3d6c903/PLP%20REDESIGN%20WEB.pen`.
These IDs belong to that exact shared document, rather than the earlier V02 source:

- Gallery: `I3eD6A` (1920), `AybcX` (1440), `hScjU` (1024), `DKZGR` (768),
  `K5YB5` (390). Desktop stage `SE29q`, selector `BDgZK`; mobile stage `FUjTH`,
  selector `MywPH`; narrative contract `pMBim` and handoff `Fs7Ap`.
- Heading: Bricolage Grotesque 700, desktop 80px / tablet 64px / mobile 46px,
  line-height 1.04, tracking -0.035em. Body: DM Sans, desktop 18px / mobile 17px.
  Desktop selector: 320px column, 16px padding, 12px gap, 104px items and 72px
  thumbnails. Mobile uses three equal columns and 64px thumbnails.
- Every native Gallery photo slot says `Pending verified PLP member photograph`.
  The featured stage explicitly says `photography-pending; not published content`.
  There is no authorized photograph in these Gallery frames. The public production
  summary still omits `photoStories`; the only adjacent local community image is
  the established Ngobrol Santai composite, not Gallery member photography.
- Latest owner requirements override the older inset stage, visible bottom-left
  caption and mobile no-pin annotations: keep the heading inside a full-viewport
  background, use glass navigation, and pin actual multi-story sequences in both
  desktop and mobile. Empty content retains three honest pending slots without
  selectable fake records or artificial scroll travel. One photo uses normal flow.
- Reviews native `P5zYw` specifies a whole-story 180ms opacity transition and exact
  identity/quote/avatar mapping. Latest owner autoplay direction overrides its old
  no-autoplay note; the existing seven-second interval and approved design remain.

Native exports, same-source comparison and interaction evidence are described in
`qa/final-gallery-review/README.md`. Photographic parity remains a production
content dependency; synthetic, visibly labeled QA fixtures are excluded from Vercel.

## Latest owner motion correction — empty Gallery and sliding Reviews

The owner now explicitly requires three presentation slots even before photography is supplied. Empty, partial and populated Galleries share one fullscreen controller and three selectors; pending slots remain labeled as unpublished photography. Three-slot travel is 1.5 viewports, with the final interval held before release and the same progress reversed. Reduced motion retains normal-flow manual selection. This supersedes the historical empty/single-photo no-pin instructions above.

The owner also requires visible outgoing/incoming review movement. Keep the native card, identity/avatar binding, typography and compact pagination, but use a 420 ms, 48 px whole-story slide with coordinated opacity instead of the historical 180 ms opacity-only transition. The existing seven-second autoplay clock and unobtrusive keyboard-discoverable pause mechanism remain. This supersedes the older no-autoplay and opacity-only notes, without changing Champions' shared fade keyframes.
