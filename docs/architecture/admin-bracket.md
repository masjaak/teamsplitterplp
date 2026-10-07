# Bracket workflow ownership

## Legacy room editor

Selected-room and legacy tournament tools compose `BracketAdminSection` with the
existing room identity, roster and Split Team output. Its reactive query is
`brackets.getBracketBoard`; persisted `brackets`/`bracketMatches` remain authoritative.
The orchestration owner retains creation, reset, explicit scheduling, board/list
selection and roster-sheet state. Public board components remain shared with member
routes and retain their existing presentation contract.

`LegacyRoundRobinEditor` owns round grouping and standings presentation;
`LegacyDoubleElimEditor` owns winner/lower/grand-final grouping. Both and the
single-elimination renderer use the same `LegacyBracketMatchCard` owner. Card state
owns score/winner/MVP drafts and pending mutation admission. The registered backend
APIs and client mutation wrappers retain their original module/function paths.

## Preserved transitions and lifetimes

| Event | State / effect |
| --- | --- |
| Same match ID receives reactive result changes | Keep local score/winner/MVP drafts |
| Different match ID | Reset card draft from the new match |
| List → board → list | Cards unmount; drafts reset from persisted match |
| Switch list/board | Keep parent scheduling controls and selected mode |
| Parent remount | Restore per-room schedule mode; default manual |
| Explicit Auto Jadwal | Compute/persist bulk times; reject missing start/empty items |
| Save/reset result | Result mutation and audit; never reschedule matches |
| Result save rejection | Keep draft; report local error; clear busy admission |
| MVP change | Persist independently; on failure restore persisted MVP |

Creation/reset retain their confirmation boundaries. Reactive query readback requires
no polling or second synchronization write. Compatibility `reload` remains an async
no-op. Existing comments describing automatic result rescheduling are historical;
the explicit no-op and mounted regression are the current behavior contract.

## Permission and compatibility boundaries

Navigation assigns `bracket_match` to canonical Bracket Match and selected-room routes.
Canonical tournament operations are also used by Tournament Management; capability
ownership must be proven before changing shared APIs. Legacy registered operations
currently use generic admin guards. Architecture extraction does not change that
policy. The section matrix retains ACTIVE_PARTIAL until remaining permission and
canonical frontend/backend decomposition checkpoints are verified.

Tests: `BracketAdminSection.lifecycle.test.tsx`, competition architecture checks,
bracket pairing/builder/swap guards, schedule, MVP and public bracket helpers.
