# Pak Login Pak Web/App

## Overview

Pak Login Pak is a Mobile Legends: Bang Bang (MLBB) community web and app platform for mature gamers, fathers, and working professionals in Indonesia. The platform is designed to streamline community matchmaking ("mabar"), host internal tournaments, share real-time community updates, map out member distributions, and provide an installable PWA mobile shell for active members. It serves as the official web and app presence for the Pak Login Pak community.

---

## Production

- **Production URL**: [https://www.pakloginpak.web.id](https://www.pakloginpak.web.id)
- **Current Status**: Production active. The public landing page, PSEO routes, and member portal features are fully merged and live on the production domain.

---

## Current Status

The production environment is active and serving as the primary hub for the Pak Login Pak community. Staging exists as an optional deployment environment for pre-flight testing. 
- Technical SEO, GEO, and PSEO foundations are fully implemented and indexable.
- Real-time matchmaking rooms, tournament brackets, and distribution maps are powered by Convex and synced instantly to the client.
- Auth-gated member portals and admin settings are functional and secured.

---

## Main Features

- **Public Landing Page**: Branded landing experience detailing community values, active statistics, and sponsor info.
- **Member Registration & Profile**: Auth-gated portal (via Clerk) for member profiles, in-game nicknames, ranks, primary/secondary roles, and communication preferences.
- **Auto-Balance Team Splitter**: Automatically splits registered room players into balanced 5v5 teams based on tier ranks and roles.
- **Tournament Bracket Generator**: Single and Double Elimination bracket generator (supporting up to 64 teams) with real-time match scoring and MVP tags.
- **Tournament RSVP**: Allows community members to declare availability status (Yes / Maybe / No) for active matches.
- **Jadwal & Match Schedule**: Public scheduling system with calendar integration (Google Calendar, Outlook, Apple Calendar via `.ics` exports).
- **Distribution Map**: Geographic choropleth and marker map aggregating member sebaran across 60+ cities and provinces in Indonesia.
- **Admin Dashboard**: username/password-protected control panel for community settings, team management, player badges, manual bracket editor, announcement updates, and administrative roster tools.
- **Progressive Web App (PWA)**: Full offline-caching capability, splash screens, and bottom tab navigation for mobile devices.
- **SEO & PSEO Infrastructure**: robots.txt, sitemap.xml, llms.txt, Open Graph, Twitter cards, and dedicated search landing pages.

---

## Public Pages

The following public marketing and PSEO landing pages are live on the production site:

- **Homepage**: [https://www.pakloginpak.web.id/](https://www.pakloginpak.web.id/)
- **About/Tentang**: [https://www.pakloginpak.web.id/about](https://www.pakloginpak.web.id/about)
- **Distribution Map**: [https://www.pakloginpak.web.id/distribution-map](https://www.pakloginpak.web.id/distribution-map)
- **Tournament Info**: [https://www.pakloginpak.web.id/turnamen](https://www.pakloginpak.web.id/turnamen)
- **FAQ Page**: [https://www.pakloginpak.web.id/faq](https://www.pakloginpak.web.id/faq)
- **PSEO - Komunitas MLBB Bapak-Bapak**: [https://www.pakloginpak.web.id/komunitas-mobile-legends-bapak-bapak](https://www.pakloginpak.web.id/komunitas-mobile-legends-bapak-bapak)
- **PSEO - Turnamen MLBB Komunitas**: [https://www.pakloginpak.web.id/turnamen-mlbb-komunitas](https://www.pakloginpak.web.id/turnamen-mlbb-komunitas)
- **PSEO - Mabar MLBB Malam**: [https://www.pakloginpak.web.id/mabar-mlbb-malam](https://www.pakloginpak.web.id/mabar-mlbb-malam)
- **PSEO - Komunitas MLBB Indonesia**: [https://www.pakloginpak.web.id/komunitas-mlbb-indonesia](https://www.pakloginpak.web.id/komunitas-mlbb-indonesia)
- **PSEO - Jadwal Turnamen**: [https://www.pakloginpak.web.id/jadwal-turnamen](https://www.pakloginpak.web.id/jadwal-turnamen)
- **PSEO - Sponsor Komunitas Gaming**: [https://www.pakloginpak.web.id/sponsor-komunitas-gaming](https://www.pakloginpak.web.id/sponsor-komunitas-gaming)

---

## SEO, GEO, and PSEO

Technical SEO foundations are optimized for discovery and local search (GEO/PSEO):

- **Robots Policies (`public/robots.txt`)**: Allows search engines to crawl public marketing and PSEO paths while blocking admin/auth/private paths.
  - [View robots.txt](https://www.pakloginpak.web.id/robots.txt)
- **XML Sitemap (`public/sitemap.xml`)**: Indexed public routes with last modified dates.
  - [View sitemap.xml](https://www.pakloginpak.web.id/sitemap.xml)
- **LLMs Discovery (`public/llms.txt`)**: Informational profile of the community and major links optimized for AI agents and LLM scrapers.
  - [View llms.txt](https://www.pakloginpak.web.id/llms.txt)
- **Schema Markup**: Programmatic `Organization`, `WebSite`, `FAQPage`, `WebPage`, and `BreadcrumbList` JSON-LD schemas are correctly embedded.

---

## Tech Stack

### Frontend & Routing
- **React**: UI rendering library.
- **TanStack Start & Router**: Modern SSR framework and file-based client-side router.
- **Tailwind CSS**: Core styling and custom soft-card utility variables.
- **Radix UI**: Accessible UI component primitives.
- **Framer Motion**: UI micro-animations and transitions.
- **Leaflet**: Map engine for geographic distribution visualization.
- **SheetJS (xlsx)**: Client-side parser for community census Domisili sheets.

### Backend & Infrastructure
- **Convex**: Real-time database, cloud functions, and file storage.
- **Clerk**: Member authentication and session management.
- **Vercel**: Edge routing, dynamic middleware, and SSR build hosting.

---

## Project Structure

- `convex/` — Backend schema, serverless database mutations/queries, and server guards.
- `src/routes/` — App file-based routes (TanStack Router).
- `src/components/` — UI components and domain-specific widgets.
- `src/features/` — Feature modules (landing page structure, team splitter logic).
- `src/lib/` — Shared utilities, helpers, and state machines.
- `public/` — Static assets, icons, manifest files, and technical SEO files.

---

## Local Development

Set up and run the project locally using `npm` (based on `package-lock.json`):

1. **Install dependencies**: `npm install`
2. **Start backend services**: `npx convex dev` (creates dev deployment and configures `.env.local`)
3. **Start frontend development server**: `npm run dev`
4. **Run typescript compile check**: `npm run typecheck`
5. **Run test suite**: `npm test`
6. **Build for production**: `npm run build`

---

## Environment Variables

The project uses environment variables for local development and production deployment.

Only variable names are documented here. Real values must never be committed to the repository.

### Public Client Variables

These variables may be exposed to the browser when prefixed with `VITE_`, so they must not contain private secrets.

- `VITE_CONVEX_URL` — Public Convex client URL.
- `VITE_CONVEX_SITE_URL` — Public Convex site/backend asset URL.
- `VITE_CLERK_PUBLISHABLE_KEY` — Public Clerk publishable key.
- `VITE_CLERK_SIGN_IN_URL` — Optional Clerk sign-in route override.
- `VITE_CLERK_SIGN_UP_URL` — Optional Clerk sign-up route override.
- `SUPERADMIN_BOOTSTRAP_PIN` — server-only one-time PIN for activating the first Superadmin; regular Admins are provisioned by a Superadmin.

### Server-Side Variables

These variables are used by backend/server-side processes and must be stored only in secure environment configuration.

- `CONVEX_DEPLOYMENT` — Convex deployment identifier.
- `CONVEX_URL` — Convex backend URL used by server-side integrations (e.g. Edge middleware).
- `CLERK_SECRET_KEY` — Clerk backend secret key.

A template of required variables may be available in `.env.example`.

Never commit `.env.local`, production secrets, admin credentials, API keys, or private tokens.

---

## Deployment

### Backend (Convex)
Convex serverless database mutations and schemas are deployed manually before frontend pushes:
`npx convex deploy --yes`

### Frontend (Vercel)
Commits pushed to the `main` branch are automatically built and deployed to the production domain (`https://www.pakloginpak.web.id`) by Vercel.

---

## Admin and Private Areas

The application contains private routes `/admin` and `/profile` to manage community data, announcements, and profiles. Access to admin areas uses Admin username/password sessions (with a dedicated first-Superadmin bootstrap step), while member profiles are auth-gated via Clerk. To preserve community privacy and prevent indexing errors, these routes are explicitly blocked in `robots.txt` and excluded from `sitemap.xml`.

---

## Maintenance Notes

- Keep sitemap (`public/sitemap.xml`) updated whenever new public routes are added.
- Public route updates must be mirrored in the allowed list of `public/robots.txt`.
- Do not commit real environment variables or credentials to the repository.
- Ensure that backend migrations are deployed (`npx convex deploy`) prior to frontend merges.

---

Pak Login Pak is maintained as an active community platform. Documentation should stay aligned with production features, public routes, and deployment state.
