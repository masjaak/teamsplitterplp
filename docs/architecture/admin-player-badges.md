# Player Badges contracts

## Dependency packet

`/admin/player-badges` and `/admin/badges` retain separate route definitions,
head metadata, token/focus/login boundaries and the canonical shell path. Both
compose `src/features/admin/player-badges/BadgeManagement.tsx`. The feature owns
the manual form, reactive badge list and independently mounted auto-award form;
no new hook, state store or backend layer is needed.

Queries/commands remain player_badges.listPlayerBadges, addPlayerBadge,
removePlayerBadge and autoAwardChampionBadges. All three commands already enforce
player_badges, matching navigation/shared shell. The public badge list feeds the
room badge provider; getMyBadges derives member ownership from server Clerk identity
and joins profiles.by_clerkUserId → playerBadges.by_nickname. The documented public
listBadgesForNicknames entrypoint has no static caller and is retained UNKNOWN.

Persistence owners are playerBadges, profiles, rooms, players and brackets.
Auto-award loads rooms.by_roomCode → brackets.by_roomCode → players.by_roomId.
Its existing dedupe collects playerBadges; no speculative index accompanies
structural movement. Seed data and runtime rows remain merged by the public
provider. No Hermes/Inbox/notification command is involved.

## State lifetimes

Manual fields, tier and busy state live in BadgeManagement. Successful manual
submission clears nickname/displayName/label/season and retains tier. Rejection
retains the draft. Reactive badge-list updates never reset form inputs.

Auto-award has its own room/season/finalist/busy state. Confirmation precedes the
mutation. Rejection/cancellation retains inputs; success clears its own inputs
and checkbox, leaving the manual draft untouched. Removal requires confirmation.
Both forms retain their original DOM, copy, classes, commands and reset behavior.

## Harness and preserved boundaries

Mounted lifecycle tests run against the original route owner before extraction,
then the feature with only its import changed. They cover independent drafts,
reactive rows, successful/failed manual and automatic submissions and removal.
Architecture checks bound both route shells and the feature, prohibit unrelated
feature internals/route imports and enforce all three command capabilities.
The browser smoke catalog covers both badge URLs. Existing pure award, admin
guard, member-ownership, navigation and stable-route tests remain authoritative.

Source observations requiring separate behavior regressions: automatic awards
use a compact whitespace-stripped nickname while member/public lookup preserves
internal spaces; the finalist option is passed without supplying a runner-up.
Pure whitespace normalization and legacy persisted rows remain compatibility
boundaries. Finalist support additionally depends on authoritative final-match
evidence and display-tier support. Do not alter these business rules in extraction.
