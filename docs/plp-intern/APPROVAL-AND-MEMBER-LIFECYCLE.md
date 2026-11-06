# Approval and member lifecycle

## Production release update — 2026-11-05

The Admin Member Management UI and backend are deployed. Approve reuses the canonical guarded member-verification transition. The member action is reversible website-membership deactivation with a required reason and audit actor/time; it does not erase member data, delete Clerk identities, or remove WhatsApp participants. No live member was approved or deactivated for verification.

Implementation contract updated 2026-11-06. No production member was changed for QA.

## Manual and bot approval

`Manual Approve` is a distinct admin decision for complete pending/needs-review profiles with a valid eligibility attestation. It requires `member_review`, explicit confirmation, a reason and the current profile version. Rejected, banned, deactivated, deleted and security-review profiles remain blocked. The audit stores the admin ID and label, reason, before/after status and timestamp. It does not claim Hermes proved WhatsApp membership.

Automatic approval, the Hermes path, and confirmed-join-claim approval remain gated by fresh canonical Ngobrol presence proof. `row.canApprove` is the manual decision projection; it does not weaken the automatic path.

## Deactivate and delete

`Nonaktifkan Member` remains reversible and website-scoped. It records an admin reason and time; it does not change tournament history, delete the Clerk account or kick anyone from WhatsApp.

`Hapus Member` is a separate irreversible action gated by `member_delete` (or superadmin access). The UI previews related record counts, asks for a reason, requires an explicit impact confirmation and the typed phrase `HAPUS MEMBER`; the mutation checks the preview and profile version again. It leaves a profile tombstone so retained rows and audit references stay valid, scrubs profile identity and account-scoped secrets, removes private review/cache/hygiene rows, anonymizes operational and campaign records, and cancels pending invitation sends. Tournament/registration snapshots, attendance, notification delivery history and admin/audit history are retained. Shared import files, Clerk accounts and WhatsApp membership are not deleted or changed.

No production member has been deleted for QA.
