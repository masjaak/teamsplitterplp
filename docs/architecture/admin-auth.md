# Admin authentication and access

## Dependency map

| Surface | Owner | Contract |
| --- | --- | --- |
| Login gate and session state | `src/components/admin/AdminLoginGate.tsx`, `src/lib/admin-auth.ts` | Invitation registration, username/password login, current session/access projection |
| Admin Management route | `src/routes/admin_.admins.tsx` → `src/features/admin/admin-management/` | Superadmin-only account, invite, and capability management |
| Convex entrypoints | `convex/auth.ts` | All `api.auth.*` and `internal.auth.*` registrations, argument validators, and `listAdminAccess` return validator |
| Credential and invitation handlers | `convex/authCredentialHandlers.ts` | Login, password changes, invite issuance/registration, and their internal transactions |
| Session handlers | `convex/authSessionHandlers.ts` | Session lifecycle, current-admin projections, and PIN-attempt reads/writes |
| Account handlers | `convex/authAccountHandlers.ts` | Own-profile updates, admin listing, and account deletion |
| Access handlers | `convex/authAccessHandlers.ts` | Access projection, invite lifecycle, activation, disable, grant, and revoke |
| Credential primitives | `convex/authCrypto.ts` | Web Crypto token, invite-code, username, and PBKDF2 helpers |
| Authorization policy | `convex/admin_auth.ts` | Session validation, capability checks, and Superadmin checks |

The handlers are plain functions. They do not register Convex APIs or import the
`auth.ts` facade. Keep API names, kinds, arguments, return validators, and internal
paths at the facade so generated callers remain stable.

## Data and authorization

The backend reads or writes `admins`, `adminAccess`, `adminSessions`, `adminInvites`,
`adminAuditLogs`, and `pinAttempts`. Invite registration atomically consumes its
one-time invite while creating the account and access row. Account and access changes
retain their existing Superadmin checks and audit records. Self profile/password changes
continue to require the caller's active admin session. The special `admin_management`
capability remains ungrantable through ordinary capability assignment.

The account and access list projections use full table reads; current production
cardinality is unknown. The PIN limiter reads the newest 200 attempts globally and then
filters by normalized username. At high global login volume, an account's older recent
attempts can fall outside that cap. Preserve this behavior during structural extraction;
size/correctness changes need a separate bounded policy and production cardinality review.

## Regression coverage

`scripts/architecture-contract.test.ts` fixes the exact registration names/kinds, requires
the facade and each handler/primitive module to stay below 700/500 lines, and rejects
Convex registrations or facade imports in helpers. `src/lib/admin-management-contract.test.ts`
keeps invite-only provisioning and the Superadmin management contract visible. Convex
tests cover session authorization, invite lifecycle, rate limiting, capability resolution,
account management, and access mutations.

Production behavior remains `UNKNOWN` until an authorized authenticated admin smoke is
available. This structural change made no schema, data, permission, or API validator change.
