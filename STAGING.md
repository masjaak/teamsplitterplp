# Staging Environment

This repo runs **two parallel environments** so big features can land safely
without touching live Tournament Season 2 traffic.

```
main branch  ──►  Vercel production  ──►  Convex prod  (mellow-ermine-742)
                  teamsplitterplp.vercel.app

staging branch ─►  Vercel preview     ──►  Convex staging (hardy-panther-832)
                  *-git-staging-*.vercel.app
```

The two stacks share **nothing** — separate database, separate admin
sessions, separate functions. Schema migrations
land on staging first, get tested, then merge to main.

---

## Preview build fails with "Vercel Preview build is missing: ..."

The staging `VITE_*` variables are scoped to one branch in Vercel, so every new
branch fails. In **Settings → Environment Variables**, set them to **Preview** with
**all Preview branches** once. Keep the Production values unchanged, and do not
copy them per branch.

Contributors: clone this repository and push a branch to it. Pull requests from
a fork stop at "Authorization required to deploy" until a Vercel team member
approves each one.

---

## Quick reference

| Env     | Branch    | Vercel URL                                  | Convex URL                               | Convex deployment id |
| ------- | --------- | ------------------------------------------- | ---------------------------------------- | -------------------- |
| Prod    | `main`    | `https://teamsplitterplp.vercel.app`        | `https://mellow-ermine-742.convex.cloud` | `mellow-ermine-742`  |
| Staging | `staging` | (auto by Vercel — see "Vercel setup" below) | `https://hardy-panther-832.convex.cloud` | `hardy-panther-832`  |

---

## One-time Vercel setup (admin / repo owner)

Vercel auto-deploys every branch as a **preview**. Each push to
`staging` will trigger a fresh deploy. To make staging point at the
**staging Convex** instead of prod, scope the env vars per-environment:

1. **Vercel dashboard** → project `teamsplitterplp` → **Settings** → **Environment Variables**.
2. Edit existing `VITE_CONVEX_URL` so it's only available for **Production** (not Preview / Development).
3. Add a new entry:
   - Key: `VITE_CONVEX_URL`
   - Value: `https://hardy-panther-832.convex.cloud`
   - Environment: **Preview** only
   - (Optional) Branch override: `staging` only — so other branches' previews stay on prod data.
4. Repeat for `VITE_CONVEX_SITE_URL` if used.
5. Redeploy the staging branch once after saving (Deployments → ⋯ → Redeploy).

(Optional) If you want a stable URL like `staging-teamsplitterplp.vercel.app`:

- Vercel → Settings → Domains → add `staging-teamsplitterplp.vercel.app`
- Assign it to the `staging` git branch.

---

## Daily workflow

```
feature work
   │
   ▼
push to staging branch
   │
   ▼
Vercel auto-builds preview URL (uses staging Convex)
   │
   ▼
manual QA on the preview URL
   │
   ▼
merge staging → main via PR (only when verified)
   │
   ▼
Vercel rebuilds prod (uses prod Convex)
```

**Rules**

- Never push directly to `main`. PR from `staging` only.
- Never run `npx convex deploy --yes` from the `staging` branch
  unless you've also set up `CONVEX_DEPLOY_KEY` (see below) — the
  default `.env.local` points at **prod** and any direct deploy
  goes to prod, regardless of which git branch you're on.
- Schema changes in staging must be **additive**. When merging to
  main, verify existing prod rows still validate against the new
  schema (Convex deploy will reject incompatible migrations).
- Feature-flag any new flow that's still in QA, so a half-baked
  feature merged to main is dark by default.

---

## How to deploy Convex code to **staging** (not prod)

The Convex CLI is hard-bound to whatever `.env.local`'s
`CONVEX_DEPLOYMENT` points to. To target staging:

### Option A — Deploy key (recommended for CI / regular pushes)

1. Get a deploy key for staging:
   - `npx convex dashboard --no-open --deployment hardy-panther-832` →
     open that URL in browser.
   - Project Settings → Deploy Keys → **Generate** → copy the key.
2. Use it for every staging deploy:
   ```bash
   CONVEX_DEPLOY_KEY=<staging-key> npx convex deploy --yes
   ```
3. (CI) Add the key as a GitHub secret named `CONVEX_DEPLOY_KEY_STAGING`,
   then in your workflow:
   ```yaml
   - run: CONVEX_DEPLOY_KEY=${{ secrets.CONVEX_DEPLOY_KEY_STAGING }} npx convex deploy --yes
     if: github.ref == 'refs/heads/staging'
   ```

### Option B — Quick manual swap (one-off)

```bash
# Backup current .env.local
cp .env.local .env.local.bak

# Point to staging
sed -i.tmp 's|prod:mellow-ermine-742|prod:hardy-panther-832|' .env.local
sed -i.tmp 's|mellow-ermine-742.convex.cloud|hardy-panther-832.convex.cloud|g' .env.local
rm .env.local.tmp

# Deploy
npx convex deploy --yes

# Restore
mv .env.local.bak .env.local
```

(Or just keep two files — `.env.local.prod` and `.env.local.staging` —
and symlink whichever one is active.)

---

## Verifying staging is healthy

After staging deploy, sanity check from the CLI:

```bash
# Count of functions deployed
npx convex function-spec --deployment teamsplitter-staging | head -3

# Env vars on staging
npx convex env list --deployment teamsplitter-staging

# Open the dashboard
npx convex dashboard --deployment teamsplitter-staging
```

Expected: `functions` list non-empty and the deployment has the current Admin invite functions.

---

## Promoting staging → prod

Once staging passes QA:

```bash
# Make sure staging is up-to-date with main first
git checkout staging
git pull origin staging
git merge main      # resolve any conflicts on staging
git push

# After QA on the merged staging URL, open PR
gh pr create --base main --head staging --title "Promote staging to prod"

# After PR review + merge:
git checkout main
git pull origin main
# First run the mandatory release gate.
npm run release:check
```

If the merge changed the **schema**, deploy Convex prod **before**
Vercel prod rebuild lands traffic that expects the new schema:

```bash
# 1. Convex prod deploy (run from main branch)
npx convex deploy --yes

# 2. Vercel prod redeploy (Deployments → ⋯ → Redeploy on main)
#    or just push an empty commit to retrigger
# 3. Run the post-deploy browser smoke as documented in docs/RELEASE.md
```

---

## Rollback

If a staging-merged change breaks prod:

```bash
# Revert the merge commit on main
git checkout main
git revert -m 1 <merge-commit-sha>
git push

# Convex rollback (if schema changed)
# - Schema is forward-compatible per the additive rule, so usually nothing to roll back.
# - If you really need to: re-deploy the previous main commit:
git checkout <previous-good-sha> -- convex/
npx convex deploy --yes
git checkout main -- convex/
```

---

## Known gotchas

- **`.env.local` is gitignored** — staging URL config lives in Vercel
  env settings, not in the repo. New devs joining the project need to
  pull staging settings from Vercel dashboard or ask the owner.
- **Convex CLI's `--env-file` flag does NOT override the local
  `CONVEX_DEPLOYMENT` reliably** — confirmed empirically. Use the
  deploy key approach instead.
- **Vercel preview URL for the staging branch may rotate** if Vercel
  rebuilds — pin it via custom domain (Settings → Domains) for a
  stable QA link.
- **Admin sessions are per-deployment** — admin accounts created on
  staging don't exist on prod and vice versa. The Superadmin bootstrap
  secret is independently configured per deployment.
