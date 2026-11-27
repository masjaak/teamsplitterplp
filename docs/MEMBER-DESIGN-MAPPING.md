# Member design mapping (Pen V01.3 → app routes)

## Design source
- Native file: `/Users/masjak/Documents/PAKLOGINPAK/plp-member-app-design-v01/PLP-Member-App-V01.3.pen` (open in Pen 1.2.24 on 2026-11-27, `isDirty:false`).
- Access: **no Pencil.dev MCP server is connected to this agent session.** The `.pen` document was read directly (read-only JSON: `variables`, frame tree). The master was not modified.
- Not verified: that the shared link `app.pen.dev/s/AsnuI_…` resolves to this exact file. Inferred from it being the only member-app document open in Pen.
- **Reference renders: use `…/plp-member-app-design-v01/evidence/v01.3/{final,responsive,support,carousels,buttons}/<frameId>.png`.** The older `evidence/final` and `evidence/recovery` PNGs are V01 (room-docket Home) and do NOT match V01.3; do not compare against them.

## Tokens
Pen `variables` → `src/styles/member-redesign.css` as `--m-*` custom properties scoped to `.plp-app-shell`
(e.g. `surface/base` → `--m-surface-base`). The test `src/styles/member-redesign.test.ts` asserts the values.
Fonts: `font/display` Bricolage Grotesque Bold (96pt cut) → `/fonts/plp-bricolage-96-bold.woff2` (member only; the landing `plp-bricolage-700.woff2` is actually the ExtraBold cut, ~13% wider — confirmed 2026-11-27 by glyph metrics M 939 vs 809 and Pen title width 160px vs 183px); `font/interface` DM Sans → `/fonts/plp-dm-regular.woff2` (variable 100–900). Both already shipped; no new assets.

## Frame → route
| Pen screen (manifest key → frame ids at 1440/1024/768/390/360/320) | Route(s) | Status |
| --- | --- | --- |
| Shell header + nav (inside every screen; `BRyiG`/`e4H9E` desktop, `qwyXb`/`anWwR` mobile, `W25BR` icon button) | `MobileShell` (all member routes) | **Implemented (batch 2)** |
| home → OGo6M SEfku iPcEU Gux6j hXirV K3v7N | `/home` | **Implemented (batch B1)** |
| rooms → htbUd kLCYo eIYDX USeqB nP9ia Bz2Zv | `/jadwal`, `/room_` | **Implemented (C1, c5007e3)** |
| room-detail → iuP7g q5QR0 YNTmM rGeit t0o7y ONIUT | `/room/$roomCode` | **Implemented (C1)** — embedded participation/bracket/player-list/attendance cards still legacy-styled |
| map → m8b3pW EHvnp xRpMF Z6wE2E H69I0 Rnpaz; selected sjZ7t r2TsB6 | `/map` (member tab) | **Implemented (C2, b4fe3cf)**; `/distribution-map` is public and unchanged; vercel `/map` 308 removed |
| history → P19DqG TFvKp oloEL Oqctj pZUKp IQvmy; detail R1iOYH gfbJz; empty g83pzu dm30S | `/history` | **Implemented (C2)** |
| passport → S6r1I PmUbP c61z6B s63DSv sbeVv kRmUo | `/profile` | **Implemented (batch B2)** |
| edit → lSqpv CS6am GQc2j lJ4Qn xu6G1 T5b3G1; validation a8UkbX; failure jixni; unsaved b7u1L kPHzS | `/profile` edit mode | **Implemented (B3)**: fieldsets, inline validation, save failure, unsaved dialog (also blocks router nav + reload) |
| inbox (observed error) → s3nPVd VElCb | `/inbox`, `/inbox/$id` | **Implemented (C3, 39d8576)** |
| review (existing fields) → pH0Fp Yi6m8 | review form in Passport + member status screens | **Implemented (C4)** |
| auth-expired → K88uIj RLUUB | — | **Omitted**: no expired-session state exists (Clerk signs out → /sign-in). See MEMBER-FRAME-AUDIT.md |

## Routes with NO native frame — design-system extensions (owner decision 2026-11-27)
`sign-in`, `sign-up` (Clerk), `auth-callback`, `app-launch`, `complete-profile` (onboarding form),
`inbox_.$notificationId`, `community-invite.$notificationId`, `members`, `merch*`, `room.$roomCode.bracket`,
`team.$roomCode.$teamSlug`, `tournament.*`, `t`, `upcoming-event`, `PlpLoadingScreen`, `InstallAppPrompt`.
Public SEO/landing routes (`index`, `about`, `faq`, `turnamen*`, `komunitas-*`, etc.) are out of scope.
Decision: extend V01.3 (tokens, type, keycap buttons, feedback, plain lists, inverse/raised surfaces). Each is documented here as an extension, not a frame reproduction. Status (batch D, 2026-11-27):
- Implemented: sign-in/up + Clerk `appearance` (40754fd; real Clerk render unverified — no local key), auth-callback/app-launch error + loading screens, complete-profile/onboarding (progress bar replaces numbered circles), `/members` (668abf2), `/t`, `/tournament/$id`, `/tournament/$id/player/$pid`, `/room/$code/bracket` (e3b0ab4).
- Left unchanged on purpose (public landing): `merch*`, `team.*`, `upcoming-event`, `/distribution-map`. PortalGate keeps the old loader (`surface="public"`).

## Known deviations
- Icons: resolved — Phosphor in the member interface (owner decision 2026-11-27).
- Akun: resolved — `ZtxZk` secondary keycap, Clerk `openUserProfile()`.
- Home, data-driven differences from the static frame:
  - Greeting uses the member's preferred display name (`Halo, <name>.`); the frame's "Halo, Pak." is the sample.
  - "Jadwal belum diumumkan." line omitted: event slides carry no date field, so the app cannot tell "unannounced" from "on the poster".
  - Primary event action (when a URL exists) uses the accent face on the inverse card — extension; the frame only shows the disabled state.
  - Removed legacy sections with no frame: hero image, "Apa itu PLP" stats, feature rail, active-room summary. All destinations stay reachable from the nav (Room, History, Profil) and "Buka official merch".
  - Install and push prompts stay (frame note: "Promosi instalasi/notifikasi hanya ditampilkan secara kontekstual"), restyled to Pen feedback `kdmxX`.
- Desktop nav hides icons (design `BRyiG` is label-only).
- Passport: badges (no frame) shown as a plain list under the folio; "Contoh tampilan · identitas disamarkan" footnote omitted (sample-only); folio "Bergabung" sits in the 2-column grid on phones instead of its own inline row.
- Legacy class bridge: `soft-input`, `soft-card`, `soft-button*`, `eyebrow` inside `.plp-app-shell`/`.plp-m-scope` render as Pen inputs/keycaps/surfaces.
- Profile Edit: field rows are 2 columns from 768px (Pen shows them at 1440 only; 768/1024 follow the same row grouping). "Contoh identitas disamarkan" and "Contoh formulir…" are sample-only and omitted. Field errors show inline instead of toasts; consent errors keep both. Select triggers keep the SoftSelect chevron (lucide, shared with admin) — the only non-Phosphor icon left in member UI.
- Home discoverability (B4, 2026-11-27): active rooms → nav "Room" (desktop + mobile, every member route); history → nav + "Buka History" in Aktivitas Kamu; merch → "Buka official merch" under Tetap terhubung; profile/account → nav "Profil" + header "Akun". No Home action from the legacy page is unreachable. Aktivitas Kamu loading/empty/error/ready covered by `src/components/home/latestActivity.test.ts`. No event date is shown (no source field).
- Legacy pieces resolved in D-FINAL (1b1f639, f6ad0be): room participation/schedule/roster/attendance/confirmation/calendar, bracket status chip (member-scoped), SoftSelect caret (Phosphor inside member scope), password recovery, dead onboarding CSS removed, member titles on Bricolage 96pt Bold. Session-expired frames implemented for real Clerk ended-session statuses (e44c54b).
- Still legacy by decision: TeamLineupSheet close X (lucide; component shared with admin). SoftSelect checkmark renders in a portal outside member scope (lucide).
- Section titles render slightly wider than Pen exports (Bricolage optical-size axis) — undecided.
- Map uses the live interactive map instead of the frame's static outline; History detail shows Season (no Format field).
