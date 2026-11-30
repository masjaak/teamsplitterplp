# Media sync: rendered images vs Admin control

## Release C takeover — 2026-11-30

Production frontend inspected: `dpl_GngTp7HKBT4R59jyDnnPHECasBSP`; runtime ACTIVE v14.
That was the initial takeover inspection. Runtime was subsequently verified ACTIVE
v15 after the separate storage hotfix. P0 public-summary SQL now reads live documents
in production, with RPC/About/Landing consumer evidence in `qa/release-c/p0-production/`.
Historical per-row deploy labels below are not fresh media E2E evidence. This Admin
batch made no media publication. Shared squad logo rules are PNG/JPEG/WebP,
2,097,152 bytes. Storage metadata compatibility follow-up is `32559f4` (DEV v27,
PROD pending per handoff). Team Splitter logo upload remains NOT STARTED; catalog
display and squad logo validation do not constitute its implementation. Current
tracker: `docs/RELEASE-C-TRACKER.md`.

This is a code audit of `production/plp-canonical` from 2026-11-29. Nothing here was verified live.

Status values:
- **SYNCED**: an Admin edit reaches the consumer through code that is already deployed.
- **FIXED LOCAL**: fixed in this repository; it needs a deploy.
- **NOT SYNCED**: not connected to Admin; the reason is in the row.
- **STATIC BY DESIGN**: brand, structural or member-owned art with no Admin control on purpose.
- **NO CONSUMER**: an Admin control whose output no route renders.
- **DEAD CODE**: renders an image but has no runtime caller (kept, not deleted; AGENTS.md §8).

## Publication rule for landing images

The current image stays live until an admin publishes a replacement after `2026-11-30T00:00Z`.
- The worker (`PUBLISHED_AFTER`) and the landing code (`LANDING_PUBLISHED_AFTER`) share this
  cutoff. A test asserts they are equal (`worker.test.ts`).
- Deploying therefore changes no live image.
- The landing reads `landingAssets:listPublic` and `community:getCommunitySettings` anonymously
  through plp-runtime (the same path as the live map). New slots need no R2 fallback object and
  no worker allowlist entry: the fallback is the bundled file, and a failed or empty response
  keeps it (`landingSlotSync.test.tsx`, `LandingPage.public-data.test.tsx`).

Which timestamp each source compares, and why:
- **Landing Asset slots** (worker and landing): the row's `imageUploadedAt`.
  - This is the newest image `uploadedAt`. It is set only when a new file is uploaded; toggles
    and alt/caption edits bump `updatedAt` instead.
  - So toggling an old `/about` slot off and on after the cutoff no longer publishes it
    (`worker.test.ts`, `convex/landingAssetsImageUploadedAt.test.ts`).
  - Rows without the field (all existing data, or a runtime not yet deployed) never publish.
- **Champion Showcase**: the slide's `createdAt`. Admin reorder and toggle rewrite `updatedAt` on
  every slide (`reorderSlidesByIds`), so a reorder never publishes old slides
  (`landingChampionSync.test.ts`).
  - The cost: replacing the image of a slide created before the cutoff does not reach the
    landing. The admin adds a new slide instead.
- **Merch**: the product's `createdAt`. It is set once on insert (`merchCatalogMutations.ts`),
  while `updatedAt` is bumped by reorder, sort order and Show on landing.
  - `getLandingShowcase` now also returns `createdAt` (additive); without it, nothing publishes.
  - Explicit intent (2026-11-29): Show on landing / Featured stamps `landingPublishedAt`; the landing
    shows a product when `landingPublishedAt` or `createdAt` is after the cutoff. An existing product is
    published by toggling Show on landing off and on; products already on before the deploy stay hidden
    (archive preserved). Hide clears the stamp. Tests: `merchLandingShowcaseCreatedAt.test.ts`, `landingMerchSync.test.ts`.
- **Upcoming Event worker slots** keep `updatedAt` (NO CONSUMER, see below).

## Landing (`/`, `/about`)

| Consumer (file) | Data source | Admin control | Status | Test evidence | Deploy needed |
|---|---|---|---|---|---|
| `/about` community, app preview and mabar images (`routes/about.tsx` → `PUBLIC_LANDING_ASSETS`) | Worker `plp-public-landing-assets` → published `landingAssets:listPublic`, falling back to the fixed R2 object | Landing Assets → `community_visual`, `app_preview_visual`, `mabar_moment_visual` | FIXED LOCAL (2aa308d) | `worker.test.ts` | Worker plus `RUNTIME_URL` / `RUNTIME_PUBLISHABLE_KEY` |
| Worker slots `hero_visual`, `tournament_visual`, `upcoming_event_charity_match`, `upcoming_event_perang_bintang` | Worker (only) | Landing Assets → those slots | **NO CONSUMER**. No page renders these worker URLs: `/` does not use `assets`, and `/about` uses only the three slots above. These Admin controls are now **hidden** from Admin → Landing Assets (`visibleLandingAssets`, `model.visibility.test.ts`); data, backend and worker are unchanged. The hero is approved brand art (Hall portal) and was left untouched. The two `upcoming_event_*` rows are still read by Member Home (`listUpcomingEventPublic`, legacy keys) and stay editable in Landing Assets → Upcoming Event slides (`collectUpcomingEventRows`), so hiding their duplicate slot entries is a MERGE, not a removal. Only their *worker URL* has no consumer. `tournament_visual` is an unrelated landing slot; tournament posters are managed in Tournament admin and are unaffected | worker.test.ts | — |
| "Kenal PLP" image (`LandingReleaseA.tsx` `CommunityEditorial`) | Published `community_editorial_visual` (runtime `landingAssets:listPublic`), otherwise bundled `ngobrol.webp` with its archive caption. A published image shows only the admin's own caption | Landing Assets → **Landing: Foto Kenal PLP** (16:9) | FIXED LOCAL | `landingSlotSync.test.tsx` (slot registered, fallback, cutoff, inactive, malformed, caption), `LandingPage.public-data.test.tsx` | Frontend + plp-runtime (slot list lives in convex code) |
| Photo stories (`LandingPhotoStories.tsx`) | Published `photo_story_visual` images (max 2 active, `buildPublicImages`). Story title is the image caption, falling back to the alt text. No publication → empty state as today | Landing Assets → **Landing: Cerita Foto** (16:9) | FIXED LOCAL. Limit: 2 photos per slot | same tests | Frontend + plp-runtime |
| Champions carousel (`LandingChampions.tsx`) | Runtime `community:getCommunitySettings`, slides **created** after the cutoff; verified Season 1–3 art as fallback | Community Settings → Champion Showcase | FIXED LOCAL | `landingChampionSync.test.ts`, `LandingPage.public-data.test.tsx` | Frontend |
| Activity cards (`LandingActivityCards.tsx`, `landingActivityArchive.ts`) | Bundled archive posters | — | NOT SYNCED. The posters are text-bearing event artwork (e.g. alt "Arsip poster Pak Sparring Pak, 1 Juli 2026"), and each card's label, description and alt text describe that poster. Swapping only the image would show text that contradicts the card. A real Activity record needs its own title, alt and destination; canonical Upcoming Event rows return `actionUrl=null` (design `CMS-TO-LANDING-DATA-MAP.md`). Product decision | — | — |
| Merch section (`LandingMerchShowcase.tsx` `MerchandiseEditorial`) | Runtime `merch:getLandingShowcase` (managed catalog only), products **created** after the cutoff. Name, description, images, selector and quick-view come from the real product record. No publication → bundled archive shirts as today | Merch → Show on landing / Featured | FIXED LOCAL (owner approved 2026-11-29) | `landingMerchSync.test.ts`, `convex/merchLandingShowcaseCreatedAt.test.ts`, `LandingPage.public-data.test.tsx` | plp-runtime (`createdAt` in projection) + frontend |
| Review avatars (`EditorialReviews.tsx`) | Summary RPC `reviews[].avatarUrl` | Review Approval (member's own avatar) | SYNCED | `LandingPage.public-data.test.tsx` | — |
| Hall portal art, hero cards and ranks, map base SVG (`HallPortal.tsx`, `LandingReleaseA.tsx`, `/assets/plp-hall/*`, `landingEditorial.css` background SVG) | Bundled | — | STATIC BY DESIGN (approved brand art under public visual regression) | `check:public-visual` | — |
| CTA mark and logo (`LandingSections.tsx` `FinalCta`: `/assets/plp-hall/hero/mark-mono.png`, `/plp-logo.png`) | Bundled | — | STATIC BY DESIGN (brand) | — | — |
| Nav and footer logo (`PublicChrome.tsx`) | Bundled `/plp-logo.png` | — | STATIC BY DESIGN (brand) | — | — |
| OG image `og-pakloginpak-hero-v3.jpg` | Bundled | — | STATIC BY DESIGN (social caches key on a stable URL) | — | — |
| `LandingReviews.tsx` (`ReviewRail`) | Review avatars + logo | — | DEAD CODE (no runtime import; replaced by `EditorialReviews`) | — | — |
| `LandingLegacySections.tsx` (`LandingHero`, `TeamLogoStrip`, `ImagePanel`, legacy `FinalCta`, `AppCell`) | Landing asset URLs, team logos, bundled fallbacks | — | DEAD CODE (only re-exported from `LandingSections.tsx`; no route renders it) | — | — |
| `LandingLegacyMerchShowcase.tsx` (`FeaturedMerchProduct`, `LandingMerchShowcase`) | Merch product covers | — | DEAD CODE (only re-exported) | — | — |

## Member app and shared screens

| Consumer (file) | Rendered where | Data source | Admin control | Status |
|---|---|---|---|---|
| `HomeUpcomingEventCard.tsx` via `HomeCarouselMedia.tsx` | Member Home | `landingAssets:listUpcomingEventPublic` | Landing Assets → Upcoming Event | SYNCED (`landingAssetsUpcomingEventCrud.test.ts`) |
| `HomeChampionShowcase.tsx` via `HomeCarouselMedia.tsx` | Member Home | `community:getCommunitySettings` | Community Settings → Champion Showcase | SYNCED (not re-verified this session) |
| `UpcomingEventCarousel.tsx` | `/upcoming-event` (`UpcomingEventPage.tsx`) | `landingAssets:listUpcomingEventPublic` | Landing Assets → Upcoming Event | SYNCED |
| `RoomRegistrationPage.tsx`, `PublicRoomBracketSection.tsx` | Room pages | Room OG and winner photo storage fields | Admin room media fields | SYNCED (not re-verified this session) |
| `features/merch/*`, `merch.checkout`, `merch.order-success` | `/merch` and its subpages | Merch records and cover snapshots | Admin → Merch | SYNCED (`merchRed.test.ts`) |
| `inbox_.$notificationId.tsx` | Inbox detail | Notification `imageUrl` | Admin → Announcements | SYNCED (`docs/NOTIFICATION-FLOW.md`) |
| `SquadRegistrationForm.tsx` | Tournament squad registration | Captain's own logo upload preview | Captain; admin reviews | STATIC BY DESIGN (member-owned) |
| Bracket nodes and participants | Brackets and tournaments | squad `logoStorageId` → participant `avatarUrl` | Captain upload, admin review | SYNCED |
| `ProfilePage.tsx` | Profile | Clerk `user.imageUrl` | Member | STATIC BY DESIGN (member-owned) |
| `team-badge.tsx`, `PlayerShareCard.tsx` (`lib/branded-teams.ts`) | Teams and share card | Bundled `/team-logos/*` | Team Management (names and usage only) | STATIC BY DESIGN (fixed catalog tied to the name generator; `branded-teams.test.ts`) |
| `MobileShell.tsx`, `PlpLoadingScreen.tsx`, `MemberAccessScreens.tsx`, `AuthFlowComponents.tsx`, `CompleteProfilePage.tsx`, `ProductNotFound.tsx`, `UpcomingEventPage.tsx` header, `MerchPage.tsx` / `ProductDetail.tsx` headers | Shell, loading, access, sign-in, onboarding, 404 | Bundled `/plp-logo.png` | — | STATIC BY DESIGN (brand logo) |
| `PortalClosedScreen.tsx` | Portal closed gate (`PortalGate`) | CSS radial-gradient dot pattern, not an image file | — | STATIC BY DESIGN (decoration) |
| `src/styles.css` `background-image` (lines 476, 499, 526) | Select chevrons | Inline SVG data URIs | — | STATIC BY DESIGN (UI icon) |
| PWA icons and manifest | Install | Bundled | — | STATIC BY DESIGN |

Not checked: live R2 contents; whether production has Champion Showcase or Landing Asset rows;
runtime CORS for non-production preview origins (the map shows the same limit).
