# PROD event inventory — 2026-11-30 (read-only SQL on plp_runtime.documents)

Regs = `players` rows for the room. Squads/matches from linked tournaments. Trash = `deletedAt`.

| Code | Title | Created (UTC) | Type | Regs | Tournaments (squads/matches) | Flags | Classification | Action |
|---|---|---|---|---|---|---|---|---|
| afterbedtimemabar | — | 05-26 | room | 50 | — | Finished | KEEP HISTORICAL | none |
| pakloginpakseason2 | — | 06-06 | room | 20 | — | Archived | KEEP HISTORICAL | none |
| 2dogru | — | 07-26 | room | 35 | — | Archived | KEEP HISTORICAL | none |
| turney17agus | — | 07-30 | room + 4 tournaments | 64 | 1 completed (63 matches); 3 archived dupes (0/0, 0/0, 2079 matches) | Finished | KEEP HISTORICAL; dupes NEEDS OWNER DECISION | none (real data) |
| tn6uxn | — | 07-31 | room + 6 tournaments | 160 | all archived (one with 496 matches) | Finished | KEEP HISTORICAL | none |
| player-cadangan | — | 08-11 | room | 68 | — | Archived | KEEP HISTORICAL | none |
| testroom | TESTING ROOM | 10-15 | plain room | 0 | — | Closed | PURGE ELIGIBLE (legacy) | Tandai event uji → Hapus Room → Hapus permanen |
| c4g5jm | testroom | 10-16 | plain room | 15 | — | status Open, reg closed | ARCHIVE (real members registered) | Archive Room |
| fqv662 | SQUAD CLASH | 11-29 | plain room | 0 | — | Closed | PURGE ELIGIBLE (legacy) | same as testroom |
| bi2q2j | SQUAD CLASH | 11-29 | plain room | 0 | — | Closed | PURGE ELIGIBLE (legacy) | same as testroom |
| p5ju44 | SQUAD CLASH | 11-29 | plain room (solo) | 10 (9 Ready, 1 Batal) | none | Open | NEEDS OWNER DECISION | keep rows; close registration + closedMessage |
| d2js9f | SQUAD CLASH dummy | 11-30 | test tournament | 0 | 0/0 | test, trashed | PURGE ELIGIBLE DUMMY | Hapus permanen |
| peeycv | dummy | 11-30 | test tournament | 0 | 0/0 | test, trashed | PURGE ELIGIBLE DUMMY | Hapus permanen |
| iuzeyd | dummy | 11-30 | test tournament | 0 | 0/0 | test, trashed | PURGE ELIGIBLE DUMMY | Hapus permanen |
| bqziip | dummy | 11-30 | test tournament | 0 | 0/0 | test, trashed | PURGE ELIGIBLE DUMMY | Hapus permanen |
| itqnng | dummy | 11-30 | test tournament | 0 | 0/0 | test, trashed | PURGE ELIGIBLE DUMMY | Hapus permanen |
| ihbp5x | dummy | 11-30 | test squad tournament | 0 | 1 approved squad / 0 | test, trashed | PURGE ELIGIBLE DUMMY | Hapus permanen |
| zso7s4 | SQUAD CLASH | 11-30 | test squad tournament | 0 | 2 squads (withdrawn, draft, 8 invitations each) / 0 | test, trashed | PURGE ELIGIBLE DUMMY | Hapus permanen |

No valid official Squad Clash exists: every squad_v1 tournament is a trashed test event.
Isolation: all 10 recent `players` rows belong to p5ju44 and were created after it by members;
no new room or test event holds another event's rows. Squads are tournament-scoped.
