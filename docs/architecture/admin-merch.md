# Merch administration contracts

## Dependency packet and owners

`/admin/merch` retains route metadata, token/focus/login boundary and shared shell
capability merch. It composes MerchBoundary and MerchContent from the domain feature.

| Owner | Responsibility |
| --- | --- |
| MerchAdminSection | Existing local error boundary, persistent list/editor identity and active-tab composition; list/summary subscriptions |
| HomepageShowcaseSection | Landing selection/readiness, preview selection and sequential two-product reorder |
| OrderingActivationSection | Settings/readiness readback, expand/confirmation/busy state and open/close command |
| MerchProductList | Search/status/visibility filters, list controls and existing row commands |
| MerchEditor | Draft/dirty/validation/save state, product creation identity and conditional tab composition |
| MerchDetailTab | Existing editable fields and local size-input workflow |
| MerchMediaTab | MIME/5 MB admission, storage upload, attach/remove/reorder and upload controls |
| MerchPreviewTab | Existing public projection preview and desktop/mobile preview selection |
| MerchVariantTab | Variant list/readiness, activation/order/reorder/generation and form selection |
| MerchVariantForms | Existing create/edit variant fields and submission lifetimes |
| types/constants | Original local DTOs and category/status vocabulary |

Reuse the existing admin-merch-serializer whitelist and MerchDraft. No new store,
hook, generic form framework or shared admin owner accompanies movement.

The feature retains 27 distinct private API calls: 19 merch, six merchVariants and
two merchOrders. These lead to merchProducts, merchProductImages,
merchProductVariants, merchSettings, merchOrders, merchOrderItems and merchOrderEvents.
All 27 active private callers now enforce merch at their registered API boundary;
three historical settings APIs (autoplay, managed activation and source mode) use
the same guard. Actor labels remain sourced from the original authorized session.

Seven uncalled private APIs remain supporting/compatibility audit candidates:
reorderProducts, updateImageAlt, reorderLandingProducts, updateLandingAutoplaySettings,
activateManagedCatalog, setSourceMode and merchOrders.getRecentOrders. Historical
Merch UI ownership is proven for autoplay, managed activation and source-mode fallback;
the other four operations' runtime consumers remain UNKNOWN and retain their
existing generic guards. Do not remove them on
static absence or grant another domain permission because tables are shared.

## State lifetimes and operation ordering

MerchContent stays mounted across list/editor switches; listAdmin/getCatalogSummary
subscriptions remain mounted. Showcase, ordering controls and list filters unmount
on entering the editor and reset on returning. Editor draft/dirty/errors/toast/save
state remains mounted across all tab changes and null → created product identity.
Do not key/remount the editor on creation. Media/Preview/Variant child workflows
mount conditionally and retain their original reset behavior.

Failed editor/variant saves retain inputs. Success follows existing feedback/reset
rules. Showcase reorder remains two sequential mutations. Media retains file →
upload URL → storage POST → attach mutation → reactive query readback, cover
demotion and best-effort deletion. Existing product/archive/orderability constraints
stay backend-owned. No frontend optimistic catalog copy is introduced.

## Public/member and backend boundaries

Public catalog/showcase/product queries and use-merch own managed/static source
selection. A managed empty catalog stays empty; do not merge a static fallback.
Home, public Merch/product pages, quick view and cart retain their projection and
visual behavior. Cart storage/version compatibility remains untouched.

Checkout preview is public. Submission requires server-owned eligible verified
member identity and retains price snapshots, limits and indexed owner/idempotency
dedupe. Own order lookup returns only its owner's order timeline. No Hermes,
notification or Admin Inbox effects belong to this domain.

Convex public registrations/validators/guards and existing helper exports remain
at their original module paths during backend extraction. Internal domain owners
must not import those facades. Schema/data/permissions are separate changes.

## Backend ownership and compatibility

merch.ts retains every registration, literal validator and original auth call. Public
projection belongs to merchPublicCatalog; private readback to merchAdminQueries;
catalog lifecycle/orderability to merchCatalogMutations; storage attachment and
removal to merchMediaMutations; showcase/settings commands to merchLandingSettings.
merchCatalogPolicy owns slug/category/status/cover/storage admission and distinct
CreateMerchProductInput/UpdateMerchProductInput types. Update null clearing remains
different from creation omission. Typed QueryCtx/MutationCtx handlers delegate after
auth; original actor labels and capability wrapper shapes remain unchanged.

merchOrders keeps checkout, submission, own-order and admin registrations and
handler bodies. Quantity/contact/order-number policy belongs to merchOrderPolicy;
the existing generateOrderNumber export remains available at merchOrders.
merchVariants retains its bounded implementation and existing helper exports.
Catalog and order text cleaners have different null contracts and stay separate.

Dependencies run facade → domain owner → policy; admin preview reuses public
projection, and public/catalog owners reuse plain variant helpers. Owners cannot
import their facade. Architecture size/boundary checks and apiFacade.contract tests
protect all 43 registered API names/kinds/validators and 48 original exports across
these three modules. Extracting handlers must preserve admission, operation order,
settings defaults and public fallback semantics; no data migration accompanies it.

## Capability admission

Navigation, frontend resolver and backend entrypoints use the canonical merch
capability. Query/upload/mutation guards precede domain reads and writes; an active
admin without merch is rejected. Missing/expired/pending/disabled access remains
invalid; granted admin and superadmin use the same existing domain admission rules.
Public catalog, checkout preview, eligible-member submission and own-order lookup
retain their existing public/member ownership. No permission check is added to
plain helpers, which may serve both public and private callers.

Runtime capability regressions cover all 30 proven Merch operations, unchanged
rows/jobs on denial, and granted catalog/media/variant/public readback with actor
labels. An executable caller scan detects any new frontend operation lacking its
facade capability. Ordering-mode persistence remains a separate audit/schema defect;
authorized readiness rejection does not establish successful ordering save.

## Harness and observed behavior debt

Route-mounted acceptance tests pass before and after movement: editor draft across
conditional tabs, failed save/whitelist, creation without feedback remount and
list-filter lifetime on reactive readback/remount. Architecture checks bound the
route and each feature owner and prohibit unrelated feature internals. Existing
serializer, variant/catalog/cart, public visual and real admin/public persistence
tests remain authoritative; empty contract callbacks are not persistence evidence.

Source-proven observations requiring separate runtime regressions:

- Ordering-mode audit writes an empty orderId although the schema requires a real
  order ID; preceding settings writes may roll back. Member timeline reads are
  scoped to real order IDs. Any schema relaxation needs production shape inspection
  and backend-before-frontend release compatibility.
- Creation serializer omission is incorrectly reused for updating cleared optional
  fields; backend null/empty clearing and omission have distinct contracts.
- Same-product reactive query refresh hydrates over a dirty editor draft. A fix
  needs explicit save/readback ordering tests, including edits during a pending save.
- Variant frontend readiness omits managed source while backend orderability
  requires it; removed managed activation controls have historical product context.

These observations do not authorize changing business behavior during extraction.
