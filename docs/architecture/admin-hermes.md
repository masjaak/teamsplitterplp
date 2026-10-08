# Hermes Ops architecture

## Dependency map

`/admin/hermes` → `src/routes/admin_.hermes.tsx` session, login, shell and error boundary →
`src/features/admin/hermes/HermesOpsPage.tsx` refresh timer, period selection, pending
feature/pattern state and mutation callbacks → `components/HermesOpsHealth.tsx`,
`HermesOpsControls.tsx`, and `HermesOpsMetrics.tsx` → `api.hermesOps.getOps`,
`setFeatureEnabled`, `approveLearningPattern`, `rejectLearningPattern` →
`requireAdminCapability(..., "hermes_ops")` → `convex/hermesOps.ts` → Hermes
operational tables and the profile/community projections read for operations.

The page uses one reactive snapshot. It refreshes every 60 seconds and keeps period,
pending mutation, and toast state in the page owner. Read-only sections receive the
existing snapshot values as props. Feature controls and learning review callbacks stay
at the page owner so pending state and mutation serialization remain shared.

## API and data boundary

The active page reads agent heartbeat/capabilities, feature flags, the latest 20
operational events, bounded observability windows, and the existing web-system
summary. Agent, flag, and event reads use `by_agentId`, `by_agentId_featureKey`, and
`by_agentId_createdAt` indexes. Learning pattern writes remain guarded by
`hermes_ops`, reject unsupported or `UNKNOWN` activation, update the canonical row,
and append an operational event. Feature changes continue to require worker support
for gated capabilities and retain duplicate-flag cleanup.

Hermes Runtime and Admin Bridge semantics are compatibility boundaries. The public
Convex registrations and the member-facing bridge/outbox behavior are unchanged by
the UI extraction.

Dashboard embeds the Hermes card only when the active admin access snapshot includes
`hermes_ops`; the shared widget itself is withheld when `dashboard` is absent. This
keeps dashboard and Hermes query admission independent while preserving backend guards.
The `getOps` web-system summary also reads up to 5,001 profiles, needs-review profiles,
and join claims, then checks active invitations once per needs-review profile. These
counts can under-report above the caps and the sequential invitation checks can add
query cost. Production cardinality is unknown, so this remains a scale-boundary risk,
not a confirmed incident.

The optional `agentId` accepted by `getOps` and `setFeatureEnabled` exceeds the single
canonical agent used by the UI. Multi-agent behavior remains `UNKNOWN` until product or
runtime ownership confirms whether that broader API contract is intentional.

## Verification and status

UI contracts are in `src/lib/hermes-ops-contract.test.ts`; runtime/control behavior
is covered by `src/lib/hermes-ops-ui.test.ts`, `convex/hermesOps.test.ts`,
`convex/hermesObservability.test.ts`, `convex/hermesTournamentOps.test.ts`, and
`convex/hermesAdminBridge.test.ts`. Production status remains `UNKNOWN` because no
authenticated production smoke was performed for this checkpoint.
