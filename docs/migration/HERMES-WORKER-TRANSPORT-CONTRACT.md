# Hermes worker staging contract

The Supabase queue is an additive runtime table. The existing
plp_ops.hermes_outbound_events remains an immutable historical mirror and is
never claimed or dispatched by this worker.

## Fail-closed behavior

- The Edge Function is pinned to the PLP DEV project.
- Queue RPCs require a verified service_role JWT.
- Queue and attempt tables have forced RLS, no client grants, and no direct
  service_role table grants.
- Enqueue and claim return disabled unless the selected
  plp_ops.dispatcher_control row is owned by Supabase, dispatch is enabled,
  and all eleven cutover gates are passed.
- The migration does not modify dispatcher_control, the existing Convex
  cron registrations, or any gate. Do not turn on either dispatcher yet.

## Delivery contract

The Edge Function calls the single exact host configured by
PLP_HERMES_TRANSPORT_HOST over HTTPS, using a bearer secret and an
Idempotency-Key derived as SHA-256 from the agent and source dedupe key. The
transport URL cannot contain credentials, query parameters, or a fragment. The
request JSON is:

    {
      "agentId": "plp-hermes",
      "eventType": "member_pending_review",
      "target": "admin_group",
      "payload": {},
      "idempotencyKey": "plp_<sha256>"
    }

The transport may return {"status":"delivered","messageId":"..."} after it
accepts the message, or a confirmed retryable / permanent failure. A timeout,
invalid response, or failed acknowledgement is an unknown outcome and is not
acknowledged to the database. Its lease expires and the same idempotency key is
used on retry. The external sender must persist and honor that key for this to
prevent duplicate sends. No such sender endpoint or deduplication contract is
implemented or verified in this repository.

Confirmed transient failures retry after 30 seconds, 2 minutes, 5 minutes,
15 minutes, and 30 minutes, for at most six attempts. Permanent failures and
exhausted attempts enter dead_letter. Each claim and acknowledgement is kept
in the private attempt ledger; an expired lease is recorded as unknown.

## Remaining worker gate

This code does not register a scheduler or port the four Convex cron jobs
(match reminders, inbox purge, room auto-close, or noon invitation campaign).
It does not change active worker ownership or send messages. The worker gate
remains blocked until the external idempotent transport, schedule producers,
feature-level controls, recovery behavior, and exactly-one-owner handoff are
tested in isolated staging.
