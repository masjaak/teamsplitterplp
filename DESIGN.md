# Design pointers

This file points to the design sources. It does not define new design.

## Release C continuation (2026-11-30)

- Native inventory: 194 root frames, including 17 main page groups × six widths.
  See `qa/release-c/design-inventory.json`; the extra CMS board explains the difference
  from the historical 193-frame report.
- V01.1 palette/type overrides live in `features/admin/shared/shell/adminDesign.css`,
  imported by AdminShell, above the legacy root defaults. Existing local Bricolage
  and DM Sans faces are reused. Brand yellow stays #FFDE50.
- **Tim** (`erBLG` / `pfE21`): desktop catalog columns, labeled mobile records,
  full-width actions and snapshot guidance. Existing availability actions remain
  per row instead of inventing the mockup's unspecified bulk-selection workflow.
  Real logos/counts remain visible. The shell owns the breadcrumb.
- **Moderasi review** (`HCVc6` / `J5VvA`): search/status fields, full review text,
  role selector and vertical actions. Existing avatars, flags, reasons and visibility
  actions remain. Default filter stays Semua for compatibility. Stored enums and
  backend transitions do not change. Empty filtered results are explicit.
- Both pages have fixture screenshots at measured 1920/1440/1024/768/390/320 with
  zero page overflow and browser palette assertions. Evidence: `qa/release-c/`.
  These are actual component fixtures, not authenticated write E2E or full-shell
  pixel-perfect verification. Other page groups remain in `RELEASE-C-TRACKER.md`.

## Admin (V01.1)

- Source: `PLP-Admin-Dashboard-V01.1.pen` with `ADMIN-UX-REDESIGN-V01.md` and `V01.1-HANDOFF.md`
  (owner-local folder `plp-admin-dashboard-design-v01`, not in this repo).
- Tokens: scoped under `.plp-admin` in `src/styles.css` (warm neutral page, paper surface,
  ink, secondary ink, line, brand-yellow selected nav). Use these tokens and the existing
  `@/components/ui` components. Do not hardcode new colors.
- Overview `/admin` (`src/features/admin/dashboard/DashboardPage.tsx`) follows frames
  m0NmRR (1440), g8sm1 (768) and D6n2if (390):
  - "Perlu perhatian" comes first. At ≥640px it is a table with Pekerjaan, Konteks and
    Tujuan columns. Below 640px it is a vertical block with a full-width "Lihat detail" link.
  - Three flat figures follow: Room aktif, Pendaftaran terbuka and Peserta terdaftar
    (`tournaments.dashboardSummary`).
  - The header and the nav item say "Ringkasan", with the subtitle
    "Mulai dari pekerjaan yang membutuhkan keputusan."
  - Counted rows (review, draft) are hidden at 0 and show "Memuat…" while loading.
    The frame has no empty state, so with no rows the page shows a one-line status text.
    The upcoming tournament count appears under the figures.
  - The review row (and its stats query) appears only with `dashboard` and `review_approval`.
  - Deviation (accessibility): the Tujuan links are always underlined so they read as links. The frame shows plain text.
  - Hermes status and the Hermes Ops link appear only with `hermes_ops`.
  - Last come the navigation links and the existing widgets.
  - Figures come from existing queries. The sample numbers in the design are not app data.
    Overview runs no mutations.
- Shell: 240px sidebar, top-bar breadcrumb (`AdminBreadcrumb`).

## Member (V01.3) and Landing

See `docs/MEMBER-DESIGN-MAPPING.md` and `LANDING_PEN_NATIVE_FRAME_MAP.md`.
