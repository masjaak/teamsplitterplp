# Pak Login Pak Team Splitter — Build Plan

A mobile-first web app for a Mobile Legends WhatsApp community. Members submit their data on a public form; the admin (PIN-protected) curates players and auto-generates balanced 5-person teams ready to copy into WhatsApp.

## Scope

**In scope (tonight's priority):**
1. Public form at `/` — submit player data
2. Shared database (Lovable Cloud) so all submissions land in one place
3. Admin dashboard at `/admin` — PIN gate, player management, team split, WhatsApp copy
4. Mobile-first clean UI per the provided design rules (no icons, no gradients, solid palette)

**Out of scope:** auth/login system, dark mode, animations, icons, gaming UI flourishes.

---

## Architecture

### Backend — Lovable Cloud (Supabase)
Enable Lovable Cloud and create one table:

**`players` table**
| field | type | notes |
|---|---|---|
| id | uuid PK | default `gen_random_uuid()` |
| name | text | required |
| nickname | text | required, unique (case-insensitive) |
| main_role | text | required, enum check |
| secondary_role | text | nullable, enum check |
| rank | text | required, enum check |
| status | text | required: Ready / Tentative / Cadangan |
| is_valid | boolean | default `true` |
| created_at | timestamptz | default `now()` |
| updated_at | timestamptz | default `now()` |

**RLS policies:**
- Public INSERT allowed (anyone can submit)
- Public SELECT allowed (admin reads from browser; PIN gate is client-side UX only, not security — explicitly per spec)
- Public UPDATE/DELETE allowed (admin edits/deletes from browser)

This matches the user's explicit note: "This is not meant for high security, only to prevent regular members from accessing admin controls quickly."

### Frontend — TanStack Start routes
- `src/routes/index.tsx` — Public form
- `src/routes/admin.tsx` — PIN gate + dashboard (single route, gate toggles via local state; PIN `paklogin21` stored as constant)

### State / data
- Direct Supabase browser client (`@/integrations/supabase/client`) — simple reads/writes
- No server functions needed (per-spec security model is intentionally light)

---

## Design System

Update `src/styles.css` with the exact palette:
- bg `#F8F7F4`, surface `#FFFFFF`, text `#171717`, muted `#666666`, border `#E7E5E0`
- accent `#1F3A5F`, accent-soft `#EEF3F8`, success `#2F6B4F`, warning `#A16207`, error `#B42318`
- Font: Inter via Google Fonts
- Rounded cards, soft 1px borders, no shadows, no icons anywhere

---

## Public Form (`/`)

Single-card layout, mobile-first. Fields:
- Nama (text, required)
- Nickname ML (text, required, dedupe check)
- Main Role (select: Roamer/Jungler/Midlaner/Goldlaner/Explaner/Flex)
- Secondary Role (select, optional)
- Rank (select: Epic → Mythical Immortal)
- Status (select: Ready/Tentative/Cadangan)

Validation with friendly Indonesian errors. On submit → insert to `players`, clear form, show success message. No admin link visible.

---

## Admin Dashboard (`/admin`)

**PIN gate:** input + "Masuk Dashboard" button. Compares to `paklogin21`. Stores unlock in `sessionStorage` so refresh during session keeps access.

**Sections (stacked on mobile, grid on desktop):**

1. **Header** — title + subtitle
2. **Stats cards** — total, valid, Ready, Tentative, Cadangan, est. complete teams (`floor(valid_ready_count / 5)`), waiting list estimate
3. **Player management**
   - Search (name/nickname)
   - Filter chips: All / Ready / Tentative / Cadangan / Invalid
   - Table on desktop, cards on mobile
   - Row actions: Edit (dialog), Mark Valid/Invalid (toggle), Delete (confirm)
4. **Action buttons:** Split Team (primary), Acak Ulang, Reset Teams, Copy WhatsApp, Export CSV
5. **Generated teams** — one card per team showing 5 slots with assigned role, plus balance note
6. **Waiting List** — leftover players

---

## Team Generation Algorithm

Input: `players.filter(is_valid && status !== 'Cadangan')`, fall back to including Cadangan if needed to fill teams.

Priority order when sorting candidate pool: Ready → Tentative → Cadangan.

For each team of 5 (slots: Roamer, Jungler, Midlaner, Goldlaner, Explaner):
1. Iterate slots; pick best available player whose **main_role** matches the slot.
2. If none, pick player whose **secondary_role** matches.
3. If none, pick a **Flex** player.
4. If none, pick any remaining player (assigned role = the empty slot, flagged as forced).

Rank balancing pass: when multiple candidates fit a slot, prefer the one whose rank tier best balances the team's current avg rank tier (rank ordered Epic=1 … Mythical Immortal=6).

Stop creating teams when fewer than 5 players remain → push rest to Waiting List.

**Balance notes** computed per team:
- All 5 canonical roles filled → "Tim cukup balance."
- Missing one specific role → "Kurang {Role}."
- Forced assignments present → "Role belum ideal, tapi masih bisa jalan."
- Duplicates of one role → "Terlalu banyak role yang sama."

Reshuffle: re-run with shuffled candidate order (seeded random) so output changes but rules still apply.

Guard: if `valid_ready_count < 5` → toast "Minimal butuh 5 player valid untuk split team."

---

## WhatsApp Copy Format

Generate plain text exactly as specified in the brief (MABAR header, TEAM N blocks with `Role: Nama / Nickname`, WAITING LIST numbered, CATATAN footer). Use `navigator.clipboard.writeText`. Toast: "Format WhatsApp berhasil dicopy."

Export Player List → CSV download (name, nickname, main_role, secondary_role, rank, status, is_valid, created_at).

---

## File plan

- `src/styles.css` — palette + Inter
- `src/routes/index.tsx` — public form
- `src/routes/admin.tsx` — PIN gate + dashboard shell
- `src/components/admin/StatsCards.tsx`
- `src/components/admin/PlayerTable.tsx` (responsive table/card)
- `src/components/admin/EditPlayerDialog.tsx`
- `src/components/admin/TeamResults.tsx`
- `src/components/admin/WaitingList.tsx`
- `src/lib/team-splitter.ts` — pure algorithm + WhatsApp formatter + CSV export
- `src/lib/players.ts` — Supabase CRUD helpers + types/enums
- Migration: create `players` table + RLS policies

---

## QA before handing off

Walk the 23-step checklist from the brief: seed ~15 dummy players, verify public ↔ admin separation, PIN error/success, search/filter, edit/invalidate/delete, split produces 5-per-team with balance notes, reshuffle varies output, WhatsApp copy is clean, refresh persists data, mobile layout readable. Remove dummy data before final.
