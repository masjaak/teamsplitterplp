# Pak Login Pak — Team Splitter

> Tool mabar Mobile Legends 5v5 buat komunitas Indonesia. Daftar mabar, split team auto-balance, lihat bracket tournament, share ke WhatsApp — semua di satu link. Sekarang juga: **member profile**, **mobile PWA shell**, **tournament RSVP**, dan **add to calendar**.

🌐 **Live:** [teamsplitterplp.vercel.app](https://teamsplitterplp.vercel.app)
🧪 **Staging:** [staging-teamsplitterplp.vercel.app](https://staging-teamsplitterplp.vercel.app)
🏆 **Tournament aktif:** [Pak Login Pak Season 2](https://teamsplitterplp.vercel.app/room/pakloginpakseason2)
📊 **Distribution map:** [komunitas di seluruh Indonesia](https://teamsplitterplp.vercel.app/distribution-map)

---

## 🧭 What this is

Public-form mabar coordinator + member portal untuk komunitas **Pak Login Pak** (Father Father Game Brotherhood). Gantiin chaos koordinasi WhatsApp dengan satu PWA yang:

- **Member portal** — sign-in via Google (Clerk), profil dengan rank/role, RSVP tournament, mobile shell + bottom nav
- **Open form pendaftaran** (solo player atau registrasi tim 4 pemain, public guests OK)
- **Auto-close** ketika kuota penuh / deadline lewat / jam main mulai
- **Auto-split tim 5v5** dengan rank balancing + role matching (4-tier fallback)
- **Generate bracket tournament** (Single Elim atau Double Elim, sampai 64 team)
- **Add to Calendar** — Google Calendar + Apple/Outlook (.ics) export
- **Share preview WhatsApp / Discord** dengan banner OG per-room (admin upload)
- **Distribution map** komunitas se-Indonesia berbasis upload Excel
- **Realtime** — semua admin action push ke public viewer instan via Convex websocket
- **Installable PWA** — add to home screen di iOS/Android dengan splash screen, offline cache, native-feel

## 📈 Komunitas saat ini

| Metric | Value |
|---|---|
| Total member terdaftar | **168+** |
| Kota tercover | **62+** |
| Provinsi tercover | **21+** |
| Coverage | **100%** |
| Tournament selesai | 1 (Champion: **Push Rank RT**) |
| Branded team identity siap pakai | **20** |

Stats live dari Convex `distributionSnapshots` + `rooms` + `brackets` — diupdate setiap admin upload census atau menyelesaikan tournament.

---

## ✨ Fitur Utama

### 👤 Member Portal & Mobile Shell (Phase 2)
- **Sign-in via Google atau email** (Clerk auth)
- **Profile** — WhatsApp name, in-game nickname, MLBB ID, main + secondary role, rank ladder, registration mode (solo / team), notification preferences
- **Mobile bottom nav** 5-tab: Home / Jadwal / Map / History / Profil
- **Avatar overlap-card style** dengan small pencil edit overlay (tap → Clerk account modal: ganti foto, ubah email, sign-out)
- **Home tab community landing** — admin-uploaded hero banner, "Apa itu PLP" intro, sosmed cards (Discord, Instagram, Threads, YouTube, TikTok), champion showcase, quick actions (Update Profil, Lapor Admin via WhatsApp)
- **Installable PWA** — add to home screen, branded splash with logo pop animation + tagline, network-first / cache-first hybrid service worker for offline

### 🗳️ Tournament RSVP (Phase 3)
- **Per-room availability signal**: Iya / Mungkin / Engga (3 buttons + optional 200-char note)
- **Live summary** visible to all members — "X iya · Y mungkin · Z engga"
- **Admin RSVP detail panel** at `/admin/bracket/$roomCode` — list nickname/role/rank/note, expandable
- Stored independently from registration form (members can signal interest before committing)

### 📅 Add to Calendar (Phase 4a)
- **Google Calendar** — pre-filled URL, opens in new tab → tap Save
- **Apple Calendar / Outlook / Samsung / Thunderbird** — `.ics` file download
- **No OAuth setup needed** — works for all calendar apps, zero user friction
- Phase 4b (auto-sync via Google Calendar API) on hold pending Cloud Console setup

### 🎮 Public Room (`/room/<roomCode>`)
- Form pendaftaran solo atau tim (4 pemain, 1 kapten + 3)
- Status pill realtime: Open / Penuh / Berjalan / Tutup / Arsip
- Hero banner per-room (admin upload OG image)
- RSVP card (Phase 3) + Add to Calendar button (Phase 4a)
- Daftar player live + Jadwal Match accordion
- Auto-rebuild dari persisted `team_name` + `assigned_role` saat refresh

### 🏗️ Tournament Builder (admin)
- Build empty bracket structure dulu (4/8/10/12/16/24/32/64 team)
- Assign team ke setiap slot 1-by-1 via dropdown
- **Random** / **Seeded** / **Manual** auto-assign
- **Isi Dummy Team** — instant fill untuk preview layout sebelum real teams
- Single Elimination + Double Elimination dengan winner/loser/grand_final brackets
- BYE auto-resolve di Start Tournament
- Match result + MVP per match

### 🛠️ Admin Dashboard
- **Community Settings** (`/admin/community`) — edit hero banner, intro text, sosmed links, admin WhatsApp number, champion showcase
- **Community Analytics** — distribution map admin
- **Team Management** — branded identity assignment + lock-out
- **Player Badges** — legendary / champion / mvp tier per player
- **Bracket Match** dedicated route per room
- **Kelola Admin** — admin user management
- **PIN-protected** sub-routes via shared `<AdminLoginGate>` (Phase 1 hardening — no PIN in bundle)

### ⚖️ Team Splitter
- Status priority: Ready > Tentative > Cadangan
- Role matching: main role > secondary role > flex > forced
- Rank balancing across teams
- Branded identity assignment (RM, CS, BT, WJ, SL, PRT, KI, LL, PR, LSS, +10 more)
- Reshuffle untuk re-roll seed

### 📊 Distribution Map (`/distribution-map`)
- Upload Excel/CSV → parse → aggregate by city → render Indonesia map
- **Multi-sheet workbook** support (auto-pick sheet dengan most city data)
- **Permissive parser** — sheet cuma butuh kolom city/domisili/lokasi
- **Smart alias resolution**: Jogja→Yogyakarta, Tangsel→Tangerang Selatan, Kalteng→Palangkaraya, dll. (50+ aliases)
- **Typo handling**: Tangxel/Tangerang Selafan → Tangerang Selatan
- **Live re-aggregation**: alias improvements auto-apply tanpa re-upload
- Markers + choropleth modes
- Province leaderboard, growth tracking, community health score

### 📱 WhatsApp / Discord Share
- Edge middleware inject room-specific OG meta tags untuk crawler
- Per-room OG image upload via admin (Convex storage)
- **Auto-compress 1200×630 JPG <300KB** client-side sebelum upload
- Fallback ke global og-image untuk room tanpa custom upload
- Diagnostic headers: `x-plp-og: room | static-page | fallback`

### 🔄 Realtime via Convex
- Public room + admin dashboard subscribe via `useQuery` websocket
- Match result save → public board update <1 detik
- No polling, no stale-response races

---

## 🛠 Tech Stack

### Frontend

| Layer | Library | Versi |
|---|---|---|
| UI framework | [React](https://react.dev) | 19.2 |
| Routing | [TanStack Router](https://tanstack.com/router) (file-based) | 1.168 |
| Meta-framework | [TanStack Start](https://tanstack.com/start) (SSR + prerender) | 1.167 |
| Build / dev server | [Vite](https://vitejs.dev) | 7.3 |
| Styling | [Tailwind CSS](https://tailwindcss.com) v4 + custom soft-card design system | 4.2 |
| Component primitives | [Radix UI](https://radix-ui.com) (Dialog, Select, Tabs, etc.) | latest |
| Form | [React Hook Form](https://react-hook-form.com) + [Zod](https://zod.dev) | 7.71 / 3.24 |
| Animation | [Framer Motion](https://www.framer.com/motion) | 12.40 |
| Icons | [Lucide React](https://lucide.dev) | latest |
| Map | [Leaflet](https://leafletjs.com) + react-leaflet | 1.9 / 5.0 |
| Charts | [Recharts](https://recharts.org) | 2.15 |
| Toasts | [Sonner](https://sonner.emilkowal.ski) | 2.0 |
| Excel parsing | [SheetJS xlsx](https://sheetjs.com) | 0.18 |
| Image export | [html-to-image](https://github.com/bubkoo/html-to-image) | 1.11 |

### Backend

| Layer | Service |
|---|---|
| Database + serverless functions | [**Convex**](https://convex.dev) (`mellow-ermine-742`) |
| File storage | Convex Storage (per-room OG images) |
| Edge middleware (OG injection) | Vercel Edge runtime |
| Hosting | [**Vercel**](https://vercel.com) (frontend prerender + edge functions) |

### Tooling

| Tool | Purpose |
|---|---|
| TypeScript | strict, full-coverage type checking |
| Vitest | 600+ regression tests (state machines, parsers, validators) |
| ESLint + Prettier | linting + formatting |
| Bun (optional) | faster install via `bun.lock` |

---

## 🏗 Architecture

### State machines (regression-tested)

Semua percabangan logic punya transition table eksplisit + tests. Lihat detail di [`HANDOFF_CURRENT.md`](./HANDOFF_CURRENT.md). Snippet:

| State machine | Module | Tests |
|---|---|---|
| 5v5 splitter contract | `src/lib/team-splitter.ts` | 11 |
| Branded team pool + random N selection | `src/lib/branded-teams.ts` | 15 |
| Single-elim bracket builder | `convex/single_elim_builder.ts` | 10 |
| Tournament Builder mutation guards | `convex/tournament_builder_guards.ts` | 20 |
| Bracket public display gate | `src/lib/bracket-public-display.ts` | 9 |
| Empty slot label (TBD/Pemenang Match N) | `src/lib/bracket-slot-label.ts` | 6 |
| Team registration quota (4 squads/room) | `src/lib/team-registration-quota.ts` | 10 |
| Team name validator (shared client+server) | `src/lib/team-name-validation.ts` | 14 |
| Cover-fit canvas geometry (OG compressor) | `src/lib/cover-fit.ts` | 9 |
| Manual team pool persistence | `src/lib/manual-pool-store.ts` | 17 |
| Dummy team names generator | `src/lib/dummy-team-names.ts` | 9 |
| City/province aliases + aggregation | `src/services/locationAggregator.ts` | 27 |
| Active-roster 5-player clamp | `src/lib/roster-clamp.ts` | 9 |
| Substitute / Move / Swap player guards | `convex/*_guard.ts` | 32+ |

### Folder structure

```
.
├── convex/                  # Convex backend (schema + functions + tests)
│   ├── schema.ts
│   ├── rooms.ts             # rooms CRUD + per-room OG storage
│   ├── players.ts           # solo + team registration mutations
│   ├── brackets.ts          # SE/DE bracket lifecycle + Phase 8.1 builder
│   ├── distributionSnapshots.ts
│   ├── *_guard.ts           # pure decision logic (tested in vitest)
│   └── _generated/          # auto-generated by `npx convex deploy`
│
├── src/
│   ├── routes/              # file-based routing (TanStack Router)
│   │   ├── index.tsx        # homepage room list
│   │   ├── room.$roomCode.tsx          # public room form + bracket
│   │   ├── room.$roomCode.bracket.tsx  # dedicated bracket page
│   │   ├── admin.tsx                   # PIN-gated admin dashboard
│   │   ├── admin_.distribution.tsx     # distribution snapshot admin
│   │   └── distribution-map.tsx        # public community map
│   │
│   ├── lib/                 # pure helpers + state machines (testable)
│   ├── services/            # data layer (Excel parser, aggregators)
│   ├── components/          # UI components
│   │   ├── bracket/         # BracketBoardView, DoubleElimBoard, TournamentBuilderPanel
│   │   ├── distribution-map/
│   │   ├── room/
│   │   └── ui/              # shadcn-style primitives + soft-* design system
│   └── styles.css           # design tokens + soft-card utilities
│
├── public/                  # static assets (logos, OG images)
│   ├── og-image.png         # global default OG
│   ├── og-pakloginpakseason2.jpg
│   ├── og-distribution-map.jpg
│   └── team-logos/          # 20 branded team PNGs
│
├── middleware.ts            # Vercel Edge OG injection (room + static)
├── HANDOFF_CURRENT.md       # project context for incoming agents
├── AGENTS.md                # engineering rules (TDD, ConvexError, etc.)
└── README.md                # this file
```

---

## 🚀 Quick Start

### Prerequisites

- Node.js 20+ (or Bun)
- A [Convex](https://convex.dev) account (free tier OK)
- A [Vercel](https://vercel.com) account for deployment (optional for local dev)

### Install + run dev

```bash
# clone
git clone https://github.com/masjaak/teamsplitterplp.git
cd teamsplitterplp

# install
npm install
# or: bun install

# set up Convex (creates dev deployment)
npx convex dev
# follow prompts; this populates .env.local with VITE_CONVEX_URL

# start frontend
npm run dev
```

Buka http://localhost:5173 — homepage muncul dengan list rooms (kosong di awal).

### Test + typecheck + build

```bash
npm test          # vitest run (600+ tests)
npm run typecheck # tsc --noEmit
npm run build     # vite build (prerendered SPA)
```

---

## 🔐 Environment Variables

`.env` (frontend, browser-visible):

```bash
VITE_CONVEX_URL=https://your-deployment.convex.cloud
VITE_ADMIN_PIN=yourpin    # PIN gate untuk /admin
```

`.env.local` (dev only, auto-generated by `npx convex dev`):

```bash
CONVEX_DEPLOYMENT=dev:your-dev-instance
```

**Vercel Production env vars:**

| Variable | Value |
|---|---|
| `VITE_CONVEX_URL` | `https://mellow-ermine-742.convex.cloud` (or your prod URL) |
| `CONVEX_URL` | sama dengan VITE_CONVEX_URL — **wajib** untuk Edge middleware |
| `VITE_ADMIN_PIN` | PIN buat masuk `/admin` |

⚠️ `CONVEX_URL` (tanpa prefix `VITE_`) khusus server-side untuk `middleware.ts`. Tanpa ini, OG share preview gak resolve room data.

---

## 🚢 Deployment

### Frontend (Vercel)

```bash
git push origin main
# Vercel auto-rebuild
```

### Convex backend (manual)

Convex schema + functions di-deploy MANUAL (bukan via Vercel build hook):

```bash
npx convex deploy --yes
```

⚠️ **Order matters:** kalau ada perubahan di `convex/schema.ts` atau function signatures, deploy Convex DULU sebelum push frontend. Kalau gak, frontend di Vercel akan call function yang belum ada → toast "Server Error".

Detail di `AGENTS.md` rule 3.

---

## 🗺 Roadmap

| Phase | Feature | Status | Notes |
|---|---|---|---|
| 1 | Clerk authentication + Staging environment | ✅ | Google + email sign-in, hardy-panther-832 staging Convex |
| 2 | Profile system + Mobile shell + PWA + Home tab + Sosmed | ✅ | Member portal complete |
| 3 | Tournament Availability / RSVP | ✅ | yes/no/maybe per room with notes |
| 4a | Add to Calendar (URL + ICS) | ✅ | No OAuth, works on Apple/Outlook/Google/Samsung |
| 4b | Google Calendar OAuth auto-sync | 🟡 ON HOLD | Needs Google Cloud Console setup (1-2hr user prep) + Convex+Clerk JWT integration |
| 5 | Push Notifications | ⬜ | Needs OneSignal account |
| 6 | Dashboard widgets integration | ⬜ | Internal-only |
| 7 | Roster lock extend | ⬜ | Additive |
| 8 | Match attendance | ⬜ | Needs Phase 5 |
| 9 | Achievement badges improvement | ⬜ |  |
| 10 | DB expansion (teams, attendance, calendarEvents) | 🟡 PARTIAL | profiles done; rest queued |

**Phase 4b (Google Calendar OAuth) is paused, not cancelled.** Phase 4a covers 95% of the community value (cross-platform, zero setup). Resume Phase 4b when:
- Admin needs auto-update of calendar events when tournament time changes
- User has set up Google Cloud Console (Project + Calendar API + OAuth Client ID + redirect URIs)
- Convex+Clerk JWT integration is in place for production-grade backend OAuth token access

Estimated when resumed: ~1-2hr user prep + 4-6hr implementation (token storage encrypted, refresh logic, sync engine, opt-in flow, fan-out cron).

---

## 🔍 Technical SEO, GEO & PSEO Setup

The production domain is: `https://www.pakloginpak.web.id`

- **Robots Configuration (`public/robots.txt`)**: Allows search engine crawlers to index the homepage and marketing landing pages (including PSEO routes), while blocking administrative (`/admin`), authentication (`/sign-in`, `/sign-up`), and member-only areas.
- **Sitemap (`public/sitemap.xml`)**: Lists all indexable public pages including `/about`, `/turnamen`, `/faq`, `/distribution-map`, and the newly added PSEO pages.
- **LLMs Discovery (`public/llms.txt`)**: Standard structured details for AI/LLM crawlers about the community, activities, and main public landing links.
- **PSEO Pages**: SEO-optimized public landing routes built for search engines:
  - `/komunitas-mobile-legends-bapak-bapak`
  - `/turnamen-mlbb-komunitas`
  - `/mabar-mlbb-malam`
  - `/komunitas-mlbb-indonesia`
  - `/jadwal-turnamen`
  - `/sponsor-komunitas-gaming`
- **JSON-LD Schema**: Organization, WebSite, FAQPage, and BreadcrumbList schemas are embedded programmatically.

---

## 🤝 Contributing

Project ini punya engineering rules yang di-enforce by tests. Sebelum PR:

1. **TDD**: red → green untuk setiap perubahan logic. `npm test` harus hijau.
2. **Schema changes additive only**: rooms existing harus tetap valid setelah migration.
3. **User-facing errors**: `throw new ConvexError(...)` di server, `extractErrorMessage(...)` di client. Lihat `convex/userFacingErrors.test.ts` untuk static-scan rule.
4. **State machines explicit**: percabangan logic harus punya transition table di test fixture.

Detail lengkap di [`AGENTS.md`](./AGENTS.md).

---

## 📜 License

Private project untuk komunitas Pak Login Pak. Bukan official Moonton / Mobile Legends product.

Brand "Pak Login Pak" / "Father Father Game Brotherhood" © komunitas masing-masing.

---

## 🙏 Acknowledgements

- [TanStack Start](https://tanstack.com/start) untuk SSR + prerender
- [Convex](https://convex.dev) untuk realtime DB + serverless functions
- [Radix UI](https://radix-ui.com) + [shadcn/ui](https://ui.shadcn.com) untuk component primitives
- [Lovable](https://lovable.dev) untuk initial bootstrap

Made with ❤ in Indonesia. Mabar Pak.
