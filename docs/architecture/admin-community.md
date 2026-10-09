# Community Settings context packet

## Status and ownership

Repository status: `ACTIVE_BROKEN` for the reported production image-upload issue until
authenticated production upload, persistence, readback, and refresh succeed. The local
upload path is covered, but that coverage does not establish production health.

Canonical route: `/admin/community-settings`; `/admin/community` is a reachable alias.
Both compose `CommunitySettingsPage` → shared session unlock → `AdminShell` capability
gate → `CommunitySettingsAccessGate` → `CommunityForm`. The form is 665 lines and is
within the 700-line orchestration limit. `model.ts` owns response normalization and
diagnostic helpers; `ChampionShowcaseSlideEditor`, `CommunitySettingsFields`, and
`SlidePreview` own focused presentation/editing responsibilities.

## Dependency map and capability

Routes → token/focus session unlock → `AdminShell(currentPath="/admin/community-settings")`
→ `auth.getCurrentAdminAccess` and `community_settings` resolver →
`community.getAdminCommunitySettings` → form-local metadata and selection state →
`community.ts` mutations → `communitySettings` document and Convex `_storage`.

Every active private `community` query/mutation uses
`requireAdminCapability(..., "community_settings")`. Public
`community.getCommunitySettings` remains public. The route gate protects the mounted
UI; every private operation keeps its own backend guard.

`convex/community.ts` is the bounded compatibility facade for the two queries and sixteen
mutations. The canonical API fixture keeps all endpoint names, kinds, validators, and
exported normalization helpers stable. Handler ownership is split by workflow:

| Owner                          | Responsibility                                                                    |
| ------------------------------ | --------------------------------------------------------------------------------- |
| `communityReadHandlers.ts`     | Public projection and capability-gated admin readback                             |
| `communitySettingsHandlers.ts` | Settings save, upload URL, hero image, and legacy champion photo                  |
| `communityUpcomingHandlers.ts` | Compatibility mutations for embedded Upcoming Event slides                        |
| `communityShowcaseHandlers.ts` | Active Champion Showcase create/update/delete/order/toggle flow                   |
| `communityShared.ts`           | Legacy-safe document access, storage URL/deletion, normalization, and projections |
| `communityHandlerTypes.ts`     | Typed mutation inputs kept consistent with the facade validators                  |

Public slide functions and helper re-exports retain their existing `api.community.*` paths.
All private reads and mutations keep `community_settings`; `getCommunitySettings` remains
public by design. This decomposition changes code ownership only.

## Image lifecycle

### Hero image

`CommunityForm` file input → `uploadCommunityImage` validates image MIME and a 5 MiB
maximum → `community.generateCommunityImageUploadUrl` → POST original file bytes to the
signed URL → validate HTTP success and returned storage ID →
`community.setHeroImage` patches `communitySettings.heroImageStorageId` and removes the
previous storage object → reactive admin query calls `ctx.storage.getUrl` and renders the
image.

The success toast follows mutation acknowledgement. The Hero path has no explicit
readback/render-after-refresh proof yet.

### Champion Showcase desktop/mobile

Each slide has a stable ID. The file selection uses the same upload helper; the parent
immediately calls `community.updateChampionShowcaseSlide` with that ID and the selected
storage field. The backend patches only provided fields, resolves a URL for admin
readback, and deletes replaced storage. Reactive slide props update the preview.

For a Superadmin's Season 3 desktop banner only, additional diagnostics perform an
authenticated readback, record a session-scoped refresh proof, reload the page, then
require persisted image metadata and successful image render. Mobile and other slides
do not receive this explicit refresh proof. Ordinary upload success by itself does not
prove production upload → save → refresh.

If persistence fails after storage upload, the newly uploaded object can remain
unattached; no cleanup path is present. The current product report remains
`ACTIVE_BROKEN` until the production boundary is observed and the failure is fixed.

## Proven stale-image write defect

The editor keeps desktop/mobile upload IDs so Save can include them if reactive readback
has not arrived yet. A later canonical image URL change now invalidates the matching
pending ID. This preserves the immediate-save fallback while preventing a stale editor
from restoring a replaced, deleted storage ID after another admin's update.

Regression evidence: `src/routes/-admin_.community.test.tsx` first failed for both
desktop and mobile after simulating upload ID A, a reactive replacement image B, then a
metadata Save. After the fix, both payloads omit A. Existing cases still prove a pending
ID is retained when no canonical image readback has changed. This source defect is
proven independently; it is not evidence that the defect caused the reported production
upload failure.

## Data ownership and compatibility

- `communitySettings` is read with `.first()` as a singleton-style document. Image IDs
  live in this document or embedded slide records; URLs are derived through Convex
  storage. No new table or index is justified by this audit.
- Active UI APIs: `getAdminCommunitySettings`, `upsertCommunitySettings`,
  `generateCommunityImageUploadUrl`, `setHeroImage`, `clearHeroImage`, and champion
  showcase create/update/delete/reorder/toggle.
- `setChampionPhoto`/`clearChampionPhoto` and the legacy `community` Upcoming Event
  mutations have no current Community UI caller. Retain them: member/public compatibility
  and Landing Assets migration consumers remain.
- The obsolete Community `UpcomingEventSlideEditor` was removed after proving it had no
  rendered caller. Landing Assets owns the active editor; legacy Community APIs and
  stored `upcomingEvents` data remain for compatibility.
- Public/member consumers of `getCommunitySettings` include HomeTab, PublicLanding,
  About, Profile, Complete Profile, and Landing Assets migration reads.

## Tests and limits

Relevant coverage:

- `src/lib/community-image-upload.test.ts` checks file validation, mocked signed-URL
  request, POST shape, response handling, and progress/failure stages.
- `convex/communityImageUpload.integration.test.ts` checks capability, storage ID
  persistence/readback/replacement, stable slide identity, and Superadmin behavior. It
  seeds storage with `ctx.storage.store`; it does not POST to a real signed URL.
- `src/routes/-admin_.community.test.tsx` checks capability UI, old response shapes,
  diagnostic visibility, local upload state, stale-ID prevention, and readback rendering.
- `convex/community.test.ts`, public landing tests, and architecture/API contracts protect
  normalization, visibility, compatibility, and mounted ownership.

No authenticated production upload → persistence → admin readback → refresh was proven
during this checkpoint. Production status must remain `ACTIVE_BROKEN` until that exact
flow passes.
