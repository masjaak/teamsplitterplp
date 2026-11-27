# Member V01.3 native frame audit (C4)

Source: `PLP-Member-App-V01.3.pen` (read-only JSON, 2026-11-27). 80 top-level frames: 58 app screens
and 22 spec boards. Reference PNGs:
`evidence/v01.3/{final,responsive,support,carousels,buttons}`.

Owner key: **B** = batches A/B (done), **C1** rooms, **C2** map/history, **C3/C4** this fork, **spec** =
documentation board, not an app screen.

## App screens (58)

| Frame ids | Screen | Route | Owner | Status |
| --- | --- | --- | --- | --- |
| OGo6M SEfku iPcEU Gux6j hXirV K3v7N | Home 1440…320 | `/home` | B | Implemented |
| htbUd kLCYo eIYDX USeqB nP9ia Bz2Zv | Rooms overview | `/jadwal`, `/room_` | C1 | See C1 report |
| iuP7g q5QR0 YNTmM rGeit t0o7y ONIUT | Room detail (registered) | `/room/$roomCode` | C1 | See C1 report |
| m8b3pW EHvnp xRpMF Z6wE2E H69I0 Rnpaz | Community map | `/map` | C2 | See C2 report |
| sjZ7t r2TsB6 | Map selected city (proposed) | `/map` | C2 | See C2 report |
| P19DqG TFvKp oloEL Oqctj pZUKp IQvmy | History | `/history` | C2 | See C2 report |
| R1iOYH gfbJz | History detail (proposed) | `/history` | C2 | See C2 report |
| g83pzu dm30S | History empty | `/history` | C2 | See C2 report |
| S6r1I PmUbP c61z6B s63DSv sbeVv kRmUo | Player Passport | `/profile` | B | Implemented |
| lSqpv CS6am GQc2j lJ4Qn xu6G1 T5b3G1 | Profile edit | `/profile` edit | B | Implemented |
| a8UkbX | Edit validation (proposed) | `/profile` edit | B | Implemented |
| jixni | Save failure (proposed) | `/profile` edit | B | Implemented |
| b7u1L kPHzS | Unsaved profile dialog | `/profile` edit | B | Implemented |
| s3nPVd VElCb | Inbox observed error | `/inbox` | C3 | **Implemented**; list, empty, loading, detail are extensions |
| pH0Fp Yi6m8 | Review form ("Cerita untuk PLP") | `/profile` review card | C4 | **Implemented** inline (collapsed card), not a separate page — see deviations |
| K88uIj RLUUB | Authentication expired (proposed) | `PendingSessionGate` | REFINE-02 | **Implemented (copy + action) where the real state exists**: Clerk `session.status` ∈ expired/ended/revoked/removed/abandoned/replaced → `resolveSessionGateState` → `session_ended` → "Sesimu berakhir." + "Masuk kembali" (/sign-in). Previously these fell into the generic terminal screen. A session Clerk has already cleared (`session === null`) stays `signed_out` and redirects to sign-in as before — no state is fabricated. Deviation: rendered inside the auth card, not the full-page frame layout. Evidence `qa/member-redesign/shots/refine02-session-ended-{390,1440}.png`. |

## Spec boards (22) — not app screens

FgGko cover, Q9UIn UX audit/IA, HvKIY foundations, ycAmt preserved starting shape,
hCSsj / TrP31 / fW2FU / WUGUb / hOHn3 / jnY5d component boards, LIDHB interaction states,
wA9Bs data recovery & cancellation, hNYcs interaction & motion spec, pmoEO carousel storyboards,
k6oWl narrow-form QA, and viewport-context boards SLsB0 KYejn TQb0n chGZ5 fLNQn AEeQJ yOgjy
(390 context for already-listed screens). These define tokens, components and behaviour consumed by
the screens above; none maps to a route.

## Member status screens without frames (extensions, C4)

`MemberVerificationStateScreen` (pending_review, needs_update, needs_review, rejected, banned) and
`InternalNavigationErrorScreen` render outside the shell. They extend K88uIj: brand header + rule,
page introduction (display title, secondary body), one primary keycap. The member default
`RouteErrorBoundary` fallback extends the Inbox error panel (WsZ8X). Copy, targets and every access
rule are unchanged.

## Counts

- App screen frames: 58 → implemented 26 (B 22 + C3/C4 4), owned by C1/C2 30, omitted 0 (K88uIj/RLUUB now cover the real Clerk ended-session state; see row above).
- Spec boards: 22.

## Deviations

- Review form (pH0Fp/Yi6m8) is a full page with "Kembali ke Passport" in Pen; the app keeps it as the
  collapsed "Cerita untuk PLP" section inside the Passport (decided in B2). The form itself follows
  the frame: field groups, 0/240 counter, consent, privacy note, "Kirim review". The role select uses
  SoftSelect, whose chevron is a shared lucide icon.
- Inbox unread rows: bold title, a dot and visible "Belum dibaca" text (not color alone). Pen has no
  list frame; rows reuse the Home announcement plain-list pattern.
