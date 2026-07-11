# P0 Security — Mutation Protection Inventory

> Status as of Phase A completion. Tracks which Convex mutations need
> `requireAdmin(ctx, args.adminToken)` wired and which stay anonymous
> by design.
>
> **Phase A (DONE):** Server-side PIN verification + signed session
> token. The `/admin` PinGate now calls the `auth.verifyAdminPin`
> Convex action; no PIN literal in the JS bundle.
>
> **Phase B (TODO — critical 12):** Wire `requireAdmin` to the 12
> highest-impact mutations so a random visitor can't sabotage live
> tournament data via curl.
>
> **Phase C (TODO — remaining 32):** Wire the rest. Lower-impact admin
> mutations (badge crud, room OG image, etc.) — still admin-only but
> not single-curl tournament-killers.
>
> **PUBLIC (anonymous-by-design — must stay open):** Public forms +
> the auth flow itself.

## Wiring pattern

Every admin-only mutation gets the same two changes:

```ts
// convex/<file>.ts
import { requireAdmin } from "./admin_auth";

export const someAdminAction = mutation({
  args: {
    adminToken: v.string(), //  ← add at start
    // existing args...
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken); //  ← line 1
    // existing handler...
  },
});
```

Every frontend caller gets:

```tsx
import { getAdminToken } from "@/lib/admin-auth";

const token = getAdminToken();
if (!token) {
  toast.error("Sesi admin sudah kadaluarsa. Silakan masuk lagi.");
  return;
}
await someAdminAction({ adminToken: token /* existing args */ });
```

Optional helper: a `useAdminMutation(name)` hook that auto-injects
`adminToken` so individual call sites stay clean. **Recommended for
Phase B/C** — drops the per-call boilerplate to one import.

---

## PUBLIC — leave alone (5)

| File         | Mutation             | Why public                                                |
| ------------ | -------------------- | --------------------------------------------------------- |
| `auth.ts`    | `verifyAdminPin`     | Action — PIN check itself, by definition pre-auth         |
| `auth.ts`    | `revokeAdminSession` | Logout — caller already holds the token                   |
| `players.ts` | `submitPlayer`       | Legacy compatibility shim (roomCode required for a write) |
| `players.ts` | `submitPlayerToRoom` | Public registration (solo)                                |
| `players.ts` | `submitTeamToRoom`   | Public registration (team)                                |

Every public participant-creation path (`submitPlayer`, `submitPlayerToRoom`,
`submitTeamToRoom`, and the authenticated tournament joins) uses
`room_registration.assertRoomRegistrationAllowed`. It trusts only persisted
room/player data: status must be exactly `Open`, the server enforces the
deadline (`now >= deadline` is closed), `maxPlayers` is total valid-player
slots, and duplicate nicknames/member identities/team names are rejected
before the first write. Team registration also retains its separate squad cap.
`submitPlayer` accepts a missing `roomCode` only to return the no-write
`CLIENT_UPDATE_REQUIRED` error for an older installed client; it must be kept
until production telemetry confirms that old bundle is no longer in use.

---

## Phase B — Critical 12

These mutations can wreck live tournament / community data with one
curl. Protect FIRST.

| #   | File                       | Mutation                | Impact if abused                                       |
| --- | -------------------------- | ----------------------- | ------------------------------------------------------ |
| 1   | `rooms.ts`                 | `deleteRoomWithCascade` | Wipes room + all players + bracket — **unrecoverable** |
| 2   | `rooms.ts`                 | `archiveRoom`           | Hides live tournament from public                      |
| 3   | `rooms.ts`                 | `finishRoom`            | Locks tournament state mid-mabar                       |
| 4   | `rooms.ts`                 | `updateRoom`            | Changes title/schedule/closed message                  |
| 5   | `rooms.ts`                 | `createRoom`            | Spam rooms in homepage list                            |
| 6   | `players.ts`               | `deletePlayer`          | Removes player from active room                        |
| 7   | `players.ts`               | `assignTeamsToPlayers`  | Wipes/overwrites split-team result                     |
| 8   | `brackets.ts`              | `resetBracket`          | Wipes tournament progress                              |
| 9   | `brackets.ts`              | `updateMatchResult`     | Fakes match results / champion                         |
| 10  | `brackets.ts`              | `swapMatchTeam`         | Sabotages bracket pairings                             |
| 11  | `distributionSnapshots.ts` | `publish`               | Overwrites community map data                          |
| 12  | `distributionSnapshots.ts` | `remove`                | Deletes snapshot history                               |

**Estimate:** 1.5 jam — 12 mutations × ~7 min each (2-line edit on
both sides + verify build).

---

## Phase C — Remaining 32

Lower-blast-radius admin mutations. Still admin-only, just not
"one curl kills everything." Wire after Phase B is verified live.

### Players (8)

- `updatePlayer` (status, role, etc.)
- `promotePlayerToTeam`
- `markPlayerValid`
- `substitutePlayer`
- `clearTeamAssignmentsForRoom`
- `movePlayerToTeam`
- `removeTeamFromRoom`
- `renameRegisteredTeam`

### Rooms (7)

- `openRoom`
- `closeRoom`
- `deleteRoom` (no cascade — needs cascade gone first)
- `generateRoomOgUploadUrl`
- `setRoomOgImage`
- `clearRoomOgImage`
- `setRoomWinnerPhoto`
- `clearRoomWinnerPhoto`

### Brackets (7)

- `createBracketFromGeneratedTeams`
- `resetMatchResult`
- `setMatchMvp`
- `createTournamentStructure`
- `assignTeamToSlot`
- `autoAssignTeams`
- `startTournament`

### Settings (4)

- `ensureDefaultSettings`
- `saveSettings`
- `openRegistration`
- `closeRegistration`

### Distribution snapshots (2)

- `archive`
- `setActive`

### Player badges (2)

- `addPlayerBadge`
- `removePlayerBadge`

### Audit logs (1)

- `createAuditLog`

### Teams (1)

- `setTeamDisabled`

**Estimate:** 2.5 jam — 32 mutations × ~5 min each (mostly mechanical
edits once the `useAdminMutation` hook is in place).

---

## Recommended next session

1. **First commit (~30 min):** `useAdminMutation` hook in
   `src/lib/use-admin-mutation.ts` so per-call sites don't need
   `getAdminToken()` boilerplate.
2. **Phase B (1.5 jam):** wire 12 critical mutations + frontend
   callers + Convex deploy.
3. **Phase C (2.5 jam):** sweep remaining 32. Can be split across
   multiple short sessions if fatigue is a concern.

After Phase C, run a defensive grep:

```bash
# Should match only the 5 PUBLIC mutations + the 2 in auth.ts.
grep -rn "^export const.*= mutation(" convex \
  | grep -v "submitPlayer\|submitTeamToRoom\|verifyAdminPin\|revokeAdminSession\|_insertAdminSession" \
  | wc -l   #  → must match number of mutations that DO have requireAdmin
```

And add a static-scan test (similar to `userFacingErrors.test.ts`)
that fails CI if a non-public mutation's handler doesn't contain
`requireAdmin(`.
