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

## Verification and status

UI contracts are in `src/lib/hermes-ops-contract.test.ts`; runtime/control behavior
is covered by `src/lib/hermes-ops-ui.test.ts`, `convex/hermesOps.test.ts`,
`convex/hermesObservability.test.ts`, `convex/hermesTournamentOps.test.ts`, and
`convex/hermesAdminBridge.test.ts`. Production status remains `UNKNOWN` because no
authenticated production smoke was performed for this checkpoint.
