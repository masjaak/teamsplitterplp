# Design pointers

This file points to the design sources. It does not define new design.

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
