# Production Readiness — PakLoginPak / PLP PWA

> **Status: PREPARATION ONLY. Do not deploy production from this document.**
> This is the pre-deploy checklist + runbook. It contains **placeholders
> only — never paste real keys/secrets here or into the repo.** Secrets live
> in the Convex dashboard / Vercel project settings only.

Prepared in Phase 12. Verified against the actual codebase (env var usage,
`auth.config.ts`, `ClerkProvider`, `vercel.json`, portal gate, route guards).

---

## 0. Architecture facts (so the checklist makes sense)

- **Frontend:** Vite SPA, deployed to **Vercel as static SPA** (`vercel.json`:
  `framework: vite`, `outputDirectory: dist/client`). **No SSR / no Clerk
  server middleware** — `clerkMiddleware()` is intentionally disabled
  (`src/start.ts`); auth is fully client-side via `<ClerkProvider>` in
  `src/routes/__root.tsx`.
- **Backend / DB:** Convex (source of truth). Server identity via
  `ConvexProviderWithClerk` + `convex/auth.config.ts`.
- **Auth:** Clerk (username/email + optional OAuth), Clerk JWT template named
  exactly **`convex`** → Convex validates it via `CLERK_JWT_ISSUER_DOMAIN`.
- **Admin:** separate PIN/password session (`ADMIN_PIN` + `adminSessions`),
  every admin function calls `requireAdmin`. Not Clerk-based.
- **Push:** Web Push (VAPID) — server env only; the client fetches the public
  key from Convex (`push.getVapidPublicKey`). Optional.
- **Backups:** CSV Backup Center at `/admin/backup` (Phase 11A). Google Sheets
  export exists (Phase 11B) but is **intentionally not configured** — see §3.

---

## 1. Environment variables (names only — set real values in the dashboards)

### 1a. Vercel — Production project (client, build-time `VITE_*`)

| Variable                                   | Required | Value (production)                                                                    |
| ------------------------------------------ | -------- | ------------------------------------------------------------------------------------- |
| `VITE_CONVEX_URL`                          | ✅       | Production Convex deployment URL (`https://<prod>.convex.cloud`)                      |
| `VITE_CONVEX_SITE_URL`                     | ✅       | Production Convex site URL                                                            |
| `VITE_CLERK_PUBLISHABLE_KEY`               | ✅       | **Production** Clerk publishable key (`pk_live_…`) — public, but must be the prod key |
| `VITE_CLERK_SIGN_IN_URL`                   | optional | `/sign-in` (only if overriding defaults)                                              |
| `VITE_CLERK_SIGN_UP_URL`                   | optional | `/sign-up`                                                                            |
| `VITE_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` | optional | `/`                                                                                   |
| `VITE_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | optional | `/`                                                                                   |

> The frontend reads **no** `VITE_VAPID_*` and **no** Google vars — do not add them.
> `CLERK_SECRET_KEY` is **not** used at runtime in the current SPA build
> (clerkMiddleware disabled); only add it if/when SSR + `clerkMiddleware()` is enabled.

### 1b. Convex — Production deployment (server, `process.env`, set via dashboard or `npx convex env set`)

| Variable                             | Required     | Notes                                                                |
| ------------------------------------ | ------------ | -------------------------------------------------------------------- |
| `CLERK_JWT_ISSUER_DOMAIN`            | ✅           | **Production** Clerk Frontend API / issuer URL (NOT the staging one) |
| `ADMIN_PIN`                          | ✅           | Admin login PIN — strong, prod-only value                            |
| `VAPID_PUBLIC_KEY`                   | if push used | Web Push public key                                                  |
| `VAPID_PRIVATE_KEY`                  | if push used | Web Push private key (secret)                                        |
| `VAPID_SUBJECT`                      | if push used | `mailto:` or site URL                                                |
| `GOOGLE_SHEETS_SPREADSHEET_ID`       | ❌ skip      | Phase 11B — **do not set** (see §3)                                  |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL`       | ❌ skip      | **do not set**                                                       |
| `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | ❌ skip      | **do not set**                                                       |
| `GOOGLE_SERVICE_ACCOUNT_JSON`        | ❌ skip      | **do not set**                                                       |

> `auth.config.ts` uses `applicationID: "convex"` — the Clerk JWT template
> **must be named exactly `convex`** in the production Clerk app.

---

## 2. Clerk — Production checklist

- [ ] Production Clerk **application** created (separate instance from dev/staging).
- [ ] Production **publishable key** (`pk_live_…`) → set as `VITE_CLERK_PUBLISHABLE_KEY` in Vercel prod.
- [ ] Production **secret key** (`sk_live_…`) — store securely; **not** needed at runtime today (SPA build), keep for future SSR.
- [ ] **JWT template named exactly `convex`** exists (matches `auth.config.ts` `applicationID`).
- [ ] Issuer / **Frontend API URL** confirmed → set as Convex prod `CLERK_JWT_ISSUER_DOMAIN`.
- [ ] Username login enabled; Email login enabled.
- [ ] Google OAuth configured (if used) — prod client ID/secret + callback.
- [ ] Discord OAuth configured (if used) — prod client ID/secret + callback.
- [ ] Sign-in / sign-up / after-sign-in / after-sign-up URLs configured for the prod domain.
- [ ] Production **allowed origins** include the prod domain (and any aliases).
- [ ] Custom Clerk domain (e.g. `clerk.pakloginpak.com`) configured **if used** → see CSP note in §6.

**Pending (needs human + Clerk dashboard):** all of the above — none are set in this phase.

---

## 3. Google Sheets decision (Phase 11B) — **SKIPPED**

- Live Google Sheets export is **intentionally not configured** for production now.
- **Do not set** any `GOOGLE_*` env vars; Sheets buttons/status stay hidden / "belum dikonfigurasi".
- **No** Sheets import, two-way sync, background sync, or automatic overwrite.
- **Temporary backup workflow:** use the **CSV Backup Center** (`/admin/backup`),
  then upload the CSV to Google Sheets **manually** when needed. **Convex remains the source of truth.**

---

## 4. Convex — Production checklist

- [ ] Production Convex deployment exists and is **separate** from `dev:exciting-goose-514` (staging).
- [ ] Prod `CLERK_JWT_ISSUER_DOMAIN` = **production** Clerk issuer (never the staging issuer).
- [ ] Prod `ADMIN_PIN` set (prod-only, strong).
- [ ] `VAPID_*` set on prod **only if** push is enabled in production.
- [ ] No staging keys / no staging issuer present in prod env.
- [ ] `auth.config.ts` verified to resolve the prod issuer (template `convex`).
- [ ] **No** `GOOGLE_*` vars set.

**Pending:** production Convex deploy is **out of scope this phase** — do not run
`npx convex deploy` against production here.

---

## 5. Vercel — Production checklist

- [ ] Production project's `VITE_CONVEX_URL` points to the **production** Convex (not staging).
- [ ] `VITE_CLERK_PUBLISHABLE_KEY` is the **prod** key (`pk_live_…`).
- [ ] `VITE_CONVEX_SITE_URL` set to prod Convex site URL.
- [ ] Preview/staging env (`staging-teamsplitterplp.vercel.app`) kept **separate** with staging values.
- [ ] Production **domain** configured + DNS verified.
- [ ] OAuth redirect URLs match the production domain.
- [ ] Build = `npm run build`, output `dist/client` (already in `vercel.json`).
- [ ] CSP / security headers reviewed (already set in `vercel.json` — see §6).

**Pending:** do **not** trigger a production deployment in this phase.

---

## 6. Domain / Redirect URLs

The repo already canonicalizes to **`https://pakloginpak.com`** (`public/sitemap.xml`,
`public/robots.txt`). If the production domain differs, update those two files.

| Item                   | Value / source                                            |
| ---------------------- | --------------------------------------------------------- |
| Production app domain  | `https://pakloginpak.com` (per sitemap/robots)            |
| Clerk allowed origins  | prod domain (+ Vercel alias if any)                       |
| Clerk redirect URLs    | sign-in/up + after-sign-in/up on prod domain              |
| Google OAuth callback  | Clerk-provided callback for prod instance                 |
| Discord OAuth callback | Clerk-provided callback for prod instance                 |
| Vercel domain aliases  | as configured                                             |
| Canonical URL (SEO)    | `https://pakloginpak.com/`                                |
| OG image               | `/og-image.png` (+ per-room OG images via Convex storage) |
| Sitemap                | `https://pakloginpak.com/sitemap.xml`                     |
| Robots                 | `https://pakloginpak.com/robots.txt`                      |

**CSP note (`vercel.json`):** the Content-Security-Policy allows `*.clerk.com` and
`*.clerk.accounts.dev`. If production uses a **custom Clerk domain**
(e.g. `clerk.pakloginpak.com`), add it to `script-src`, `connect-src`,
`frame-src`, and `form-action` (and `wss://` for `connect-src`) before deploy.

**Public pages to verify post-deploy:** `/`, `/about`, `/map`, `/turnamen`,
`/faq`, `/sitemap.xml`, `/robots.txt`.

---

## 7. Data backup — before any production deploy

Use the CSV Backup Center (`/admin/backup`) and store files safely:

- [ ] Export **Database Member** CSV
- [ ] Export **Profiles** CSV
- [ ] Export **Participants** CSV
- [ ] Export **Member Claims** CSV
- [ ] Export **Audit Logs** CSV
- [ ] (optional) Rooms, Push Summary
- [ ] Confirm each CSV opens correctly (headers present, UTF-8/diacritics intact)
- [ ] Store off-machine (private drive). **No Sheets sync needed.**

> Note: backups are taken per-environment. A fresh **production** deployment
> starts with an empty Convex DB unless data is intentionally migrated.

---

## 8. Security checklist

- [x] No real env files tracked by git (`check:env-safety` passes; `.gitignore` blocks `.env*`).
- [x] `.env.example` contains placeholders only (no secrets).
- [ ] No dev/test Clerk key in production (use `pk_live_…`).
- [ ] No staging Convex URL in production Vercel env.
- [x] Admin routes are auth-gated (own `AdminLoginGate`); `robots.txt` disallows `/admin`, `/members`, `/profile`, etc.
- [x] Every admin Convex mutation calls `requireAdmin` (regression test `adminMutationGuard.test.ts`).
- [x] Member mutations use server identity (`resolveClerkUserId`, Phase 9).
- [x] Public/safe queries are shape-safe — no `rawRow`, email/phone, or push `endpoint`/`p256dh`/`auth` exposed (backup whitelist + member-directory shaping).
- [x] Backup Center is admin-only; Sheets status returns booleans + masked id only.
- [x] Global Portal Gate works (`GlobalPortalGate` + `shouldBypassPortalGate`/`shouldShowPortalClosed`).
- [x] `RouteErrorBoundary` intact; `check:routes` passes (12 stable route files).
- [x] Security headers + CSP set in `vercel.json` (HSTS, X-Frame-Options DENY, nosniff, Permissions-Policy).

---

## 9. Production QA checklist (run AFTER a future prod deploy — not now)

**Public/SEO:** `/`, `/about`, `/map`, `/turnamen`, `/faq` render; `/sitemap.xml` + `/robots.txt` serve; canonical = prod domain.
**Auth:** sign-up, sign-in, sign-out; OAuth (if used); `useUser()` resolves; Convex `ctx.auth.getUserIdentity()` returns subject == Clerk user id (JWT template `convex`).
**Member:** complete-profile, profile edit, jadwal, history, join solo/party, push opt-in (if enabled).
**Admin:** `/admin` login (prod `ADMIN_PIN`); Database Member tabs load; Backup Center CSV export works; non-admin/signed-out blocked from `/admin/*`.
**Portal:** admin can close portal globally → members see closed screen, **admin still reaches `/admin`**.
**PWA:** install, service worker registers, offline shell.

---

## 10. Rollback plan

**Frontend (Vercel):** Promote the previous good deployment (Vercel → Deployments → "Promote to Production"). Instant, no rebuild.
**Backend (Convex):** Convex keeps function history; re-deploy the previous known-good code (`git checkout <good-sha>` → `npx convex deploy` to prod). Schema changes are **additive** (safe); avoid destructive migrations.
**Clerk:** revert env changes (issuer/keys) in Vercel/Convex; redeploy frontend if a key changed.
**Emergency controls:**

- App broken for members → **admin closes the portal globally** (`/admin` Portal · Global Access); admins retain `/admin` access.
- Auth broken → **roll back the Vercel deployment** to the last good build.
- Convex auth broken → verify prod **`CLERK_JWT_ISSUER_DOMAIN`** + the **`convex`** JWT template; re-deploy if needed.
- Always have the **CSV backups from §7** taken before the deploy.

---

## 11. Go / No-Go criteria

**GO only when ALL are true:**

- [ ] Production Clerk app + `convex` JWT template ready; prod publishable key in Vercel.
- [ ] Production Convex deployment ready; prod `CLERK_JWT_ISSUER_DOMAIN` + `ADMIN_PIN` set; **no** staging values; **no** `GOOGLE_*`.
- [ ] Vercel prod env points to prod Convex + prod Clerk; prod domain + OAuth redirects configured; CSP updated if custom Clerk domain.
- [ ] §7 CSV backups taken and verified.
- [ ] Full local gate green: `check:env-safety`, `check:routes`, `typecheck`, `build`, `test`.
- [ ] Rollback plan (§10) understood; admin can close portal.

**NO-GO / current blockers (as of Phase 12):**

- Production Clerk app + `convex` JWT template — **pending (manual)**.
- Production Convex deployment + env — **pending (manual)**.
- Vercel production env + domain + OAuth redirects — **pending (manual)**.
- Human browser QA across phases — **pending**.
- (Low) Old Supabase anon key rotation; repo-wide lint debt — tracked separately, not blocking.

---

## 12. What is explicitly OUT of scope (Phase 12)

Production deploy · staging→prod promotion · Google Sheets live setup/sync/import ·
two-way sync · new features · public member directory · pSEO/CMS · payments ·
auth/route rewrites · redesign · lint cleanup.
